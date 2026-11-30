/**
 * Git feature public API.
 */
export type { GitPullRequest } from "./pull-request";
export { type OpenDiffInput, openDiff } from "./commands/diffSessionFlows";
export type { DiffSource } from "./state/diffSessionStore";
export { diffTabKind } from "./diffTabKind";
export { startDiffSessionSync } from "./subscriptions/diffSessionSync";
export { type DaemonGitClient, gitRpc } from "./daemon/daemonGitClient";
export { inspectGitRepository, listGitBranches, listGitChanges } from "./commands/gitCommands";
export { useGitAuthorName } from "./hooks/useGitAuthorName";
export { refreshWorkspaceGitChanges } from "./commands/gitProjectionCommands";
export { gitProjectionStore } from "./state/gitProjectionStore";

export { useAllWorkspacesGitSync } from "./hooks/useAllWorkspacesGitSync";

// Stable UI entry points for cross-feature composition.
export { ChangesTabView } from "./features/changes-tab/ChangesTabView";
export { PullRequestTabView } from "./features/pull-request-tab/PullRequestTabView";
export { GitChangeTotals } from "./ui/GitChangeTotals";

export { PullRequestIcon } from "./ui/PullRequestIcon";

export { livePrStatus } from "./pull-request";
