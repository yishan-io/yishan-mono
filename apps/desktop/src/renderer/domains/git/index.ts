/**
 * Git feature public API.
 */
export type { GitPullRequest } from "./pull-request";
export { diffTabContentStore } from "./state/diffTabContentStore";
export { createDiffTabPlaceholder } from "./commands/diffTabPlaceholder";
export { refreshDiffTabContent, removeDiffTabContent, seedDiffTabContent } from "./commands/diffTabContentCommands";
export {
  inspectGitRepository,
  inspectGitRepositoryPath,
  listGitBranches,
  listGitChanges,
  readBranchComparisonDiff,
  readCommitDiff,
  readDiff,
  renameGitBranch,
} from "./commands/gitCommands";
export { useGitAuthorName } from "./hooks/useGitAuthorName";
export {
  incrementGitRefreshVersion,
  refreshWorkspaceGitChanges,
  setWorkspaceCurrentBranch,
  setWorkspacePullRequest,
} from "./commands/gitProjectionCommands";
export { gitProjectionStore } from "./state/gitProjectionStore";

export { useAllWorkspacesGitSync } from "./hooks/useAllWorkspacesGitSync";

// Stable UI entry points for cross-feature composition.
export { ChangesTabView } from "./features/changes-tab/ChangesTabView";
export { PullRequestTabView } from "./features/pull-request-tab/PullRequestTabView";
export { GitChangeTotals } from "./ui/GitChangeTotals";

export { PullRequestIcon } from "./ui/PullRequestIcon";

export { livePrStatus } from "./pull-request";
