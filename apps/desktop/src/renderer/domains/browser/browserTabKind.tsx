import { Box } from "@mui/material";
import type { TabKindDefinition } from "@renderer/app/contracts/tabs";
import { FaviconIcon } from "@renderer/ui/browser/FaviconIcon";
import { BrowserView } from "./features/browse/BrowserView";
import { browserSessionStore } from "./state/browserSessionStore";

/** One browser page; it stays mounted while hidden (its URL bar state and webview live on). */
function BrowserTab({ sessionKey, active }: { sessionKey: string; active: boolean }) {
  const exists = browserSessionStore((state) => Boolean(state.sessions[sessionKey]));
  if (!exists) return null;
  return (
    <Box sx={{ position: "absolute", inset: 0, display: active ? "flex" : "none", flexDirection: "column" }}>
      <BrowserView sessionKey={sessionKey} />
    </Box>
  );
}

/** Browser pages as tabs: one tab per session in the browser session store; the favicon is the tab's icon. */
export const browserTabKind: TabKindDefinition = {
  kind: "browser",
  subscribe: (listener) => browserSessionStore.subscribe(listener),
  getSessions: () =>
    Object.values(browserSessionStore.getState().sessions).map((session) => ({
      key: session.id,
      workspaceId: session.workspaceId,
      title: session.title,
      icon: session.faviconUrl,
      reveal: session.reveal,
    })),
  render: (key, view) => <BrowserTab sessionKey={key} active={view.active} />,
  renderIcon: (tab) => <FaviconIcon url={tab.icon} size={14} />,
  onClose: (key) => browserSessionStore.getState().remove(key),
  onRevealed: (key) => browserSessionStore.getState().clearReveal(key),
};
