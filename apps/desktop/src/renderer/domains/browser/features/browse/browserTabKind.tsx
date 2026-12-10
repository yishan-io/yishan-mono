import { Box } from "@mui/material";
import type { TabKind } from "@renderer/app/contracts/tabs";
import { FaviconIcon } from "@renderer/ui/browser/FaviconIcon";
import { useEffect } from "react";
import { browserSessionStore } from "../../state/browserSessionStore";
import { BrowserView } from "./BrowserView";

/** One browser page; it stays mounted while hidden (its URL bar state and webview live on). */
function BrowserTab({ sessionKey, active }: { sessionKey: string; active: boolean }) {
  const exists = browserSessionStore((state) => Boolean(state.sessions[sessionKey]));
  useEffect(() => {
    if (active && exists) browserSessionStore.getState().markShown(sessionKey);
  }, [active, exists, sessionKey]);

  if (!exists) return null;
  return (
    <Box sx={{ position: "absolute", inset: 0, display: active ? "flex" : "none", flexDirection: "column" }}>
      <BrowserView sessionKey={sessionKey} active={active} />
    </Box>
  );
}

/** Browser pages as tabs: one tab per session in the browser session store; the favicon is the tab's icon. */
export const browserTabKind: TabKind = {
  kind: "browser",
  focusTarget: "browser-address",
  subscribe: (listener) => browserSessionStore.subscribe(listener),
  getSessions: () =>
    Object.values(browserSessionStore.getState().sessions).map((session) => ({
      key: session.id,
      workspaceId: session.workspaceId,
      title: session.title,
      icon: session.faviconUrl,
      shouldSelect: session.shouldSelect,
    })),
  render: (key, view) => <BrowserTab sessionKey={key} active={view.active} />,
  renderIcon: (tab) => <FaviconIcon url={tab.icon} size={14} />,
  onClose: (key) => browserSessionStore.getState().remove(key),
  onRevealed: (key) => browserSessionStore.getState().clearReveal(key),
};
