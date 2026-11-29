/**
 * Terminal feature public API.
 */
// Leaf command + read-surface exports first: cross-domain imports (e.g. the
// agent pi provider commands) re-enter this index while the Runtime section
// below is still evaluating, so the leaf bindings must already be available.
export type { TerminalSessionLifecycleEvent } from "./daemon/terminalWireTypes";
export {
  closeTerminalSession,
  killTerminalProcess,
  listDetectedPorts,
  listTerminalSessions,
  retainOpenTerminalTabFocus,
  setActiveWorkspace,
  subscribeDetectedPorts,
  writeTerminalInput,
} from "./commands/terminalCommands";
export type { TerminalDetectedPort } from "./commands/terminalCommands";
export { useTerminalTabLookups } from "./hooks/useTerminalTabLookups";
// Terminal Runtime entry points required by cross-feature composition. These
// are function entry points into the Terminal Runtime; the Runtime instance
// itself stays internal.
export { disposeTerminalRuntimesForClosedTabs, forceFitTerminalRuntimes } from "./runtime/terminalRuntimeRegistry";

export { TerminalRecoveryCoordinator } from "./runtime/terminalRecovery";

// Explicit tab-close tombstones: app tabCloseHandler
// records tombstones through the terminal public API; the terminal reconciler
// consumes them via the domain model module.
export { recordExplicitlyClosedTerminalTabId } from "./runtime/terminalCloseTombstones";

// Stable UI entry points for cross-feature composition.
export { TerminalView } from "./features/terminal-tab/TerminalView";
export { createTerminalEventHandlers } from "./subscriptions/terminalEventHandlers";
export { TerminalSettingsView } from "./features/manage-terminal-sessions/TerminalSettingsView";
