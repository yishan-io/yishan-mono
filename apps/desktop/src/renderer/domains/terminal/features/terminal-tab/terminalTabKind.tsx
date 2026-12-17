import { Box } from "@mui/material";
import type { TabKind } from "@renderer/app/contracts/tabs";
import { LuSquareTerminal } from "react-icons/lu";
import { terminalSessionStore } from "../../state/terminalSessionStore";
import { TerminalTabPorts } from "../ports/TerminalTabPorts";
import { closeSession } from "./closeSession";
import { TerminalView } from "./TerminalView";

/** Terminal sessions as tabs: one tab per session in the terminal session store. */
export const terminalTabKind: TabKind = {
  kind: "terminal",
  focusTarget: "terminal",
  subscribe: (listener) => terminalSessionStore.subscribe(listener),
  getSessions: () =>
    Object.values(terminalSessionStore.getState().sessions).map((session) => ({
      key: session.id,
      workspaceId: session.workspaceId,
      title: session.title,
      icon: session.agentKind,
      shouldSelect: session.shouldSelect,
    })),
  // The terminal view is shown only while its tab is (its runtime lives on in the registry).
  render: (key, view) =>
    view.active ? (
      <Box sx={{ display: "flex", flexDirection: "column", height: "100%" }}>
        <TerminalView tabId={key} />
      </Box>
    ) : null,
  renderIcon: () => <LuSquareTerminal size={14} />,
  renderTrailing: (tab) => <TerminalTabPorts tabId={tab.key} />,
  onClose: closeSession,
  onRevealed: (key) => terminalSessionStore.getState().update(key, { shouldSelect: false }),
};
