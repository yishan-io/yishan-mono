import { Box } from "@mui/material";
import { BlankView } from "@renderer/ui/browser/BlankView";
import { ToolsMenu } from "@renderer/ui/browser/ToolsMenu";
import { type FormEvent, useCallback, useMemo, useRef, useState } from "react";
import { LuWrench } from "react-icons/lu";
import { normalizeUrl } from "../../normalizeUrl";
import { browserSessionStore } from "../../state/browserSessionStore";
import { UrlBar } from "./UrlBar";
import { WebviewPane } from "./WebviewPane";
import { useBrowserHistory } from "./hooks/useBrowserHistory";
import { useBrowserTools } from "./hooks/useBrowserTools";
import { useBrowserUrl } from "./hooks/useBrowserUrl";
import { useElementInspector } from "./hooks/useElementInspector";
import { useWebviewEvents } from "./hooks/useWebviewEvents";

type BrowserViewProps = {
  /** The browser session shown; also the key of its webview. */
  sessionKey: string;
};

/** One browser page: the URL bar and the webview, kept in step with the session. */
export function BrowserView({ sessionKey }: BrowserViewProps) {
  const textFieldRef = useRef<HTMLDivElement>(null);

  const { historyGroups, addHistoryEntry, filterHistory } = useBrowserHistory();

  // The page's address when the view mounts; from then on the view owns where it is and reports it to the session.
  const [initialUrl] = useState(() => browserSessionStore.getState().sessions[sessionKey]?.url ?? "");
  const url = useBrowserUrl(initialUrl);
  const {
    urlInput,
    setUrlInput,
    setActiveUrl,
    urlFocused,
    highlightIndex,
    setHighlightIndex,
    displayUrl,
    isHttps,
    isHttp,
    resolvedUrl,
    pageTitle,
    setPageTitle,
    handleUrlFocus,
    handleUrlBlur,
    resetForNavigation,
  } = url;

  const filteredHistory = useMemo(() => filterHistory(urlInput, urlFocused), [filterHistory, urlInput, urlFocused]);

  const handleNavigated = useCallback(
    (url: string) => {
      setUrlInput(url);
      browserSessionStore.getState().setUrl(sessionKey, url);
    },
    [sessionKey, setUrlInput],
  );

  const { webviewRef, setWebviewRef, canGoBack, canGoForward } = useWebviewEvents({
    tabId: sessionKey,
    resolvedUrl,
    pageTitle,
    addHistoryEntry,
    setPageTitle,
    onNavigated: handleNavigated,
  });

  const tools = useBrowserTools(webviewRef);
  const inspector = useElementInspector(webviewRef);

  const snackbarMessage = tools.snackbarMessage;
  const clearSnackbarMessage = useCallback(() => {
    tools.setSnackbarMessage("");
  }, [tools]);

  const navigateTo = useCallback(
    (rawUrl: string) => {
      const normalized = normalizeUrl(rawUrl);
      if (!normalized) {
        return;
      }
      setUrlInput(normalized);
      browserSessionStore.getState().setFaviconUrl(sessionKey, undefined);
      resetForNavigation();
      if (normalized === resolvedUrl) {
        webviewRef.current?.reload();
      } else {
        setActiveUrl(normalized);
      }
      (document.activeElement as HTMLElement)?.blur();
    },
    [sessionKey, setUrlInput, setActiveUrl, resetForNavigation, resolvedUrl, webviewRef],
  );

  const handleSubmit = useCallback(
    (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const trimmed = urlInput.trim();
      if (!trimmed) {
        browserSessionStore.getState().setFaviconUrl(sessionKey, undefined);
        resetForNavigation();
        setActiveUrl("");
        browserSessionStore.getState().setUrl(sessionKey, "");
        (document.activeElement as HTMLElement)?.blur();
        return;
      }
      const nextUrl = normalizeUrl(trimmed);
      browserSessionStore.getState().setFaviconUrl(sessionKey, undefined);
      resetForNavigation();
      if (nextUrl === resolvedUrl) {
        webviewRef.current?.reload();
      } else {
        setActiveUrl(nextUrl);
      }
      addHistoryEntry(nextUrl, "");
      (document.activeElement as HTMLElement)?.blur();
    },
    [urlInput, sessionKey, setActiveUrl, resetForNavigation, addHistoryEntry, resolvedUrl, webviewRef],
  );

  const handleUrlKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLInputElement>) => {
      if (!urlFocused || filteredHistory.length === 0) {
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setHighlightIndex((prev) => (prev < filteredHistory.length - 1 ? prev + 1 : 0));
      } else if (event.key === "ArrowDown") {
        event.preventDefault();
        setHighlightIndex((prev) => (prev > 0 ? prev - 1 : filteredHistory.length - 1));
      } else if (event.key === "Enter" && highlightIndex >= 0 && highlightIndex < filteredHistory.length) {
        event.preventDefault();
        const highlightedHistoryEntry = filteredHistory[highlightIndex];
        if (highlightedHistoryEntry) {
          navigateTo(highlightedHistoryEntry.url);
        }
      }
    },
    [urlFocused, filteredHistory, highlightIndex, setHighlightIndex, navigateTo],
  );

  return (
    <Box sx={{ height: "100%", display: "flex", flexDirection: "column", p: 1.25, gap: 1 }}>
      <UrlBar
        displayUrl={displayUrl}
        urlFocused={urlFocused}
        isHttps={isHttps}
        isHttp={isHttp}
        canGoBack={canGoBack}
        canGoForward={canGoForward}
        resolvedUrl={resolvedUrl}
        historyGroups={historyGroups}
        filteredHistory={filteredHistory}
        highlightIndex={highlightIndex}
        textFieldRef={textFieldRef}
        onUrlChange={setUrlInput}
        onSubmit={handleSubmit}
        onFocus={handleUrlFocus}
        onBlur={handleUrlBlur}
        onKeyDown={handleUrlKeyDown}
        onNavigateTo={navigateTo}
        onSetHighlightIndex={setHighlightIndex}
        onGoBack={() => webviewRef.current?.goBack()}
        onGoForward={() => webviewRef.current?.goForward()}
        onReload={() => webviewRef.current?.reload()}
        onToolsClick={(event) => tools.setToolsAnchor(event.currentTarget)}
        inspecting={inspector.inspecting}
        onToggleInspect={inspector.toggleInspecting}
      >
        <LuWrench size={14} />
      </UrlBar>
      <ToolsMenu
        anchorEl={tools.toolsAnchor}
        onClose={tools.closeToolsMenu}
        onOpenDevTools={tools.handleOpenDevTools}
        onForceReload={tools.handleForceReload}
        onTakeSnapshot={tools.handleTakeSnapshot}
        onClearCache={tools.handleClearCache}
        onClearCookies={tools.handleClearCookies}
        onClearHistory={tools.handleClearHistory}
        onClearAllData={tools.handleClearAllData}
      />
      <WebviewPane
        tabId={sessionKey}
        resolvedUrl={resolvedUrl}
        errorMessage={tools.errorMessage}
        snackbarMessage={snackbarMessage}
        onSetErrorMessage={tools.setErrorMessage}
        onSetSnackbarMessage={clearSnackbarMessage}
        setWebviewRef={setWebviewRef}
        blankContent={<BlankView historyGroups={historyGroups} onNavigateTo={navigateTo} />}
      />
    </Box>
  );
}
