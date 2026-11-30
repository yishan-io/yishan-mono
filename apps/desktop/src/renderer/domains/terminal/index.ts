/**
 * Terminal feature public API.
 */
// Leaf exports first: cross-domain imports (e.g. the agent pi provider
// commands) re-enter this index while the Runtime section below is still
// evaluating, so the leaf bindings must already be available.
export type { TerminalSessionLifecycleEvent } from "./daemon/terminalWireTypes";
export { terminalRpc } from "./daemon/daemonTerminalClient";
export { terminalFocusStore } from "./state/terminalFocusStore";
export {
  DEFAULT_TERMINAL_TITLE,
  findSessionByDaemonId,
  type TerminalSession,
  terminalSessionStore,
} from "./state/terminalSessionStore";
export { closeTerminalSession, endTerminalSession } from "./terminalSessionFlows";
export { terminalTabKind } from "./terminalTabKind";
export type { TerminalDetectedPort, TerminalSessionSummary } from "./daemon/terminalWireTypes";
export { useTerminalSessionsByDaemonId } from "./hooks/useTerminalSessionsByDaemonId";
// Terminal Runtime entry points required by cross-feature composition. These
// are function entry points into the Terminal Runtime; the Runtime instance
// itself stays internal.
export { disposeTerminalRuntimesForClosedTabs, forceFitTerminalRuntimes } from "./runtime/terminalRuntimeRegistry";

export { restoreTerminalSessionsFromDaemon } from "./runtime/terminalRecovery";

// Explicit tab-close tombstones: app tabCloseHandler
// records tombstones through the terminal public API; the terminal reconciler
// consumes them via the domain model module.
export { recordExplicitlyClosedTerminalTabId } from "./runtime/terminalCloseTombstones";

// Stable UI entry points for cross-feature composition.
export { TerminalView } from "./features/terminal-tab/TerminalView";
export { createTerminalEventHandlers } from "./subscriptions/terminalEventHandlers";
export { TerminalSettingsView } from "./features/manage-terminal-sessions/TerminalSettingsView";
