import { Box } from "@mui/material";
import type { TabKindDefinition } from "@renderer/app/contracts/tabs";
import { AgentIcon } from "@renderer/domains/agent";
import { LuSquareTerminal } from "react-icons/lu";
import { TerminalView } from "./features/terminal-tab/TerminalView";
import { terminalSessionStore } from "./state/terminalSessionStore";
import { closeTerminalSession } from "./terminalSessionFlows";

/** Terminal sessions as tabs: one tab per session in the terminal session store. */
export const terminalTabKind: TabKindDefinition = {
  kind: "terminal",
  focusTarget: "terminal",
  subscribe: (listener) => terminalSessionStore.subscribe(listener),
  getSessions: () =>
    Object.values(terminalSessionStore.getState().sessions).map((session) => ({
      key: session.id,
      workspaceId: session.workspaceId,
      title: session.title,
      icon: session.agentKind,
      reveal: session.reveal,
    })),
  // The terminal view is shown only while its tab is (its runtime lives on in the registry).
  render: (key, view) =>
    view.active ? (
      <Box sx={{ display: "flex", flexDirection: "column", height: "100%" }}>
        <TerminalView tabId={key} focusRequestKey={view.focusRequestKey} />
      </Box>
    ) : null,
  renderIcon: (tab) =>
    tab.icon ? <AgentIcon agentKind={tab.icon as never} context="tabMenu" /> : <LuSquareTerminal size={14} />,
  onClose: closeTerminalSession,
  onRevealed: (key) => terminalSessionStore.getState().update(key, { reveal: false }),
};
