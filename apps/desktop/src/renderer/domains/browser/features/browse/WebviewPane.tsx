import { Box, Button, Typography } from "@mui/material";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuRefreshCcw, LuTriangle } from "react-icons/lu";
import {
  attachWebviewPlaceholder,
  detachWebviewPlaceholder,
  getOrCreateWebview,
  parkWebview,
  syncWebviewUrl,
} from "../../runtime/webviewRegistry";

type Props = {
  tabId: string;
  /** The address to load; empty shows `blankContent`. */
  url: string;
  setWebviewRef: (element: Electron.WebviewTag | null) => void;
  blankContent: ReactNode;
};

/** The page itself, or what to show while it is blank or failed to load. */
export function WebviewPane({ tabId, url, setWebviewRef, blankContent }: Props) {
  const { t } = useTranslation();
  const webviewHostRef = useRef<HTMLDivElement | null>(null);
  const webviewElRef = useRef<Electron.WebviewTag | null>(null);
  const [loadError, setLoadError] = useState("");
  const hasError = Boolean(loadError);

  useEffect(() => {
    if (!url) {
      parkWebview(tabId);
      webviewElRef.current = null;
      setWebviewRef(null);
      return;
    }

    const placeholder = webviewHostRef.current;
    if (!placeholder) {
      return;
    }

    const webview = getOrCreateWebview(tabId, url);
    syncWebviewUrl(tabId, url);

    attachWebviewPlaceholder(tabId, placeholder);
    webview.style.opacity = hasError ? "0" : "1";
    webview.style.pointerEvents = hasError ? "none" : "auto";

    webviewElRef.current = webview;
    setWebviewRef(webview);

    return () => {
      detachWebviewPlaceholder(tabId, placeholder);
      parkWebview(tabId);
      if (webviewElRef.current === webview) {
        webviewElRef.current = null;
        setWebviewRef(null);
      }
    };
  }, [tabId, url, hasError, setWebviewRef]);

  useEffect(() => {
    const webview = webviewElRef.current;
    if (!webview) {
      return;
    }

    const handleDidFailLoad = (event: Event) => {
      const detail = event as { errorCode?: number; errorDescription?: string; validatedURL?: string };
      if (detail.errorCode === -3) {
        return;
      }
      const desc = detail.errorDescription?.trim() || "Navigation failed.";
      const target = detail.validatedURL?.trim() || url;
      setLoadError(`${desc}: ${target}`);
    };

    const handleDidStartLoading = () => {
      setLoadError("");
    };

    webview.addEventListener("did-fail-load", handleDidFailLoad);
    webview.addEventListener("did-start-loading", handleDidStartLoading);

    return () => {
      webview.removeEventListener("did-fail-load", handleDidFailLoad);
      webview.removeEventListener("did-start-loading", handleDidStartLoading);
    };
  }, [url]);

  const handleReload = useCallback(() => {
    setLoadError("");
    webviewElRef.current?.reload();
  }, []);

  return (
    <Box
      sx={{
        flex: 1,
        minHeight: 0,
        border: "1px solid",
        borderColor: "divider",
        borderRadius: 1,
        overflow: "hidden",
        position: "relative",
      }}
    >
      {url ? (
        <>
          <Box ref={webviewHostRef} sx={{ width: "100%", height: "100%" }} />
          {hasError ? (
            <Box
              sx={{
                position: "absolute",
                inset: 0,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: 2,
                p: 4,
                bgcolor: "background.paper",
              }}
            >
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: 56,
                  height: 56,
                  borderRadius: "50%",
                  bgcolor: "error.lighter",
                }}
              >
                <LuTriangle size={24} color="#f44336" />
              </Box>
              <Typography sx={{ fontSize: 16, fontWeight: 600, color: "text.primary" }}>
                {t("common.browser.loadFailed")}
              </Typography>
              <Typography sx={{ fontSize: 13, color: "text.secondary", textAlign: "center", maxWidth: 400 }}>
                {loadError}
              </Typography>
              <Box sx={{ display: "flex", gap: 1, mt: 1 }}>
                <Button size="small" variant="outlined" startIcon={<LuRefreshCcw size={14} />} onClick={handleReload}>
                  {t("common.actions.retry")}
                </Button>
              </Box>
            </Box>
          ) : null}
        </>
      ) : (
        blankContent
      )}
    </Box>
  );
}
