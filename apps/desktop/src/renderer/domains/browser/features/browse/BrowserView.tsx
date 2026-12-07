import { Box, IconButton, Tooltip } from "@mui/material";
import { getDesktopHostBridge } from "@renderer/transport/host/bridge";
import { BlankView } from "@renderer/ui/browser/BlankView";
import { ICON_BUTTON_GAP } from "@renderer/ui/common/iconButtonGroup";
import type { BrowserHistoryGroup } from "@shared/contracts/desktopBridge/browser";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuArrowLeft, LuArrowRight, LuExternalLink, LuRefreshCcw } from "react-icons/lu";
import { addHistoryEntry } from "../../mutations/historyMutations";
import { browserHistoryQuery } from "../../queries/browserHistory";
import { browserSessionStore } from "../../state/browserSessionStore";
import { AddressField } from "./AddressField";
import { InspectButton } from "./InspectButton";
import { ToolsMenu } from "./ToolsMenu";
import { WebviewPane } from "./WebviewPane";
import { normalizeUrl } from "./normalizeUrl";
import { useAddressFieldFocus } from "./useAddressFieldFocus";
import { useWebviewEvents } from "./useWebviewEvents";

const NO_HISTORY: BrowserHistoryGroup[] = [];

type Props = {
  /** The browser session shown; also the key of its webview. */
  sessionKey: string;
  /** The page is shown. */
  active: boolean;
};

/** One browser page: the toolbar and the webview, kept in step with the session. */
export function BrowserView({ sessionKey, active }: Props) {
  const { t } = useTranslation();
  const historyGroups = useQuery(browserHistoryQuery).data ?? NO_HISTORY;
  // The page's address when the view mounts; from then on the view owns where it is and reports it to the session.
  const [initialUrl] = useState(() => browserSessionStore.getState().sessions[sessionKey]?.url ?? "");
  // The address asked for; the webview is told to load it.
  const [requestedUrl, setRequestedUrl] = useState(() => normalizeUrl(initialUrl));
  // The address the page is at, which moves with links and redirects.
  const [currentUrl, setCurrentUrl] = useState(initialUrl);
  const [pageTitle, setPageTitle] = useState("");

  const handleNavigated = useCallback(
    (url: string) => {
      setCurrentUrl(url);
      browserSessionStore.getState().setUrl(sessionKey, url);
    },
    [sessionKey],
  );
  const { webviewRef, setWebviewRef, canGoBack, canGoForward } = useWebviewEvents({
    tabId: sessionKey,
    resolvedUrl: requestedUrl,
    pageTitle,
    setPageTitle,
    onNavigated: handleNavigated,
  });

  const navigate = (rawUrl: string) => {
    const url = normalizeUrl(rawUrl);
    setCurrentUrl(url);
    setPageTitle("");
    browserSessionStore.getState().setFaviconUrl(sessionKey, undefined);
    if (!url) {
      setRequestedUrl("");
      browserSessionStore.getState().setUrl(sessionKey, "");
      return;
    }
    if (url === requestedUrl) {
      webviewRef.current?.reload();
    } else {
      setRequestedUrl(url);
    }
    const isKnown = historyGroups.some((group) => group.entries.some((entry) => entry.url === url));
    if (!isKnown) addHistoryEntry(url, "");
  };
  const addressInputRef = useRef<HTMLInputElement>(null);
  useAddressFieldFocus({ sessionKey, active, isBlank: !currentUrl, inputRef: addressInputRef });

  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;

  // An agent asks for an address through the session; it loads as if typed.
  const navigateTo = browserSessionStore((state) => state.sessions[sessionKey]?.navigateTo);
  useEffect(() => {
    if (navigateTo === undefined) return;
    browserSessionStore.getState().clearNavigation(sessionKey);
    navigateRef.current(navigateTo);
  }, [navigateTo, sessionKey]);

  return (
    <Box sx={{ height: "100%", display: "flex", flexDirection: "column", p: 1.25, gap: 1 }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: ICON_BUTTON_GAP }}>
        <IconButton
          size="medium"
          aria-label={t("common.browser.back")}
          disabled={!canGoBack}
          onClick={() => webviewRef.current?.goBack()}
        >
          <LuArrowLeft size={14} />
        </IconButton>
        <IconButton
          size="medium"
          aria-label={t("common.browser.forward")}
          disabled={!canGoForward}
          onClick={() => webviewRef.current?.goForward()}
        >
          <LuArrowRight size={14} />
        </IconButton>
        <IconButton size="medium" aria-label={t("common.browser.reload")} onClick={() => webviewRef.current?.reload()}>
          <LuRefreshCcw size={14} />
        </IconButton>
        <AddressField
          url={currentUrl}
          pageTitle={pageTitle}
          historyGroups={historyGroups}
          onNavigate={navigate}
          inputRef={addressInputRef}
        />
        <InspectButton webviewRef={webviewRef} sessionKey={sessionKey} />
        <Tooltip title={t("common.browser.openExternal")}>
          <span>
            <IconButton
              size="medium"
              aria-label={t("common.browser.openExternal")}
              disabled={!requestedUrl}
              onClick={() => void getDesktopHostBridge().apps.openUrl({ url: requestedUrl })}
            >
              <LuExternalLink size={14} />
            </IconButton>
          </span>
        </Tooltip>
        <ToolsMenu webviewRef={webviewRef} />
      </Box>
      <WebviewPane
        tabId={sessionKey}
        url={requestedUrl}
        setWebviewRef={setWebviewRef}
        blankContent={<BlankView historyGroups={historyGroups} onNavigateTo={navigate} />}
      />
    </Box>
  );
}
