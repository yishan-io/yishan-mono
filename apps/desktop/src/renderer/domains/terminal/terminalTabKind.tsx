import { Box } from "@mui/material";
import type { TabKindDefinition } from "@renderer/app/contracts/tabs";
import { TerminalView } from "./features/terminal-tab/TerminalView";
import { terminalSessionStore } from "./state/terminalSessionStore";
import { closeTerminalSession } from "./terminalSessionFlows";

/** Terminal sessions as tabs: one tab per session in the terminal session store. */
export const terminalTabKind: TabKindDefinition = {
  kind: "terminal",
  subscribe: (listener) => terminalSessionStore.subscribe(listener),
  getSessions: () =>
    Object.values(terminalSessionStore.getState().sessions).map((session) => ({
      key: session.id,
      workspaceId: session.workspaceId,
      title: session.title,
      icon: session.agentKind,
      reveal: session.reveal,
    })),
  render: (key, view) => (
    <Box sx={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <TerminalView tabId={key} focusRequestKey={view.focusRequestKey} />
    </Box>
  ),
  onClose: closeTerminalSession,
  onRevealed: (key) => terminalSessionStore.getState().update(key, { reveal: false }),
};
