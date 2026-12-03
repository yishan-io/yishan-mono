/**
 * Git feature public API.
 */
export { type OpenDiffInput, openDiff } from "./commands/diffSessionFlows";
export type { DiffSource } from "./state/diffSessionStore";
export { diffTabKind } from "./diffTabKind";
export { changesRightPanel, pullRequestRightPanel } from "./rightPanels";
export { startDiffSessionSync } from "./subscriptions/diffSessionSync";
export { startGitEventHandlers } from "./subscriptions/gitEventHandlers";
export { inspectGitRepository, listGitChanges } from "./commands/gitCommands";
export { gitProjectionStore } from "./state/gitProjectionStore";

export { useSelectedWorkspaceGitSync } from "./hooks/useSelectedWorkspaceGitSync";
export { useAllWorkspacesGitSync } from "./hooks/useAllWorkspacesGitSync";

// Stable UI entry points for cross-feature composition.

export { WorkspaceGitInfo } from "./features/workspace-git-info/WorkspaceGitInfo";

export { livePrStatus } from "./pull-request";
