import type { GitBranchDiffSummary, WorkspaceRecord } from "../daemon/generated";
import { type GitChangeSections, countUniqueChangedPaths, sumGitChangeLines } from "./changeSections";

/** How much a workspace changed. */
export type WorkspaceChangeTotals = { files: number; additions: number; deletions: number };

const NO_CHANGES: WorkspaceChangeTotals = { files: 0, additions: 0, deletions: 0 };

/** True when git can be asked about the workspace: a checkout that is there, not a folder project's plain directory. */
export function hasGit(workspace: WorkspaceRecord | undefined): workspace is WorkspaceRecord {
  return Boolean(workspace?.localPath && !workspace.nonGit && (!workspace.state || workspace.state === "active"));
}

/** A branch as the remote has it; "" stays "". */
export function toRemoteBranch(branch: string): string {
  return !branch || branch.includes("/") ? branch : `origin/${branch}`;
}

/** The branch a workspace's commits are compared with: its source branch on the remote, or "" without one. */
export function getWorkspaceTargetBranch(workspace: WorkspaceRecord | undefined): string {
  return toRemoteBranch(workspace?.sourceBranch?.trim() ?? "");
}

/**
 * A workspace's working tree plus its commits on top of the target branch.
 * Zero until both parts are known (the branch part only when there is a target
 * branch): with one part alone the numbers would jump once the other arrives.
 */
export function combineWorkspaceChanges(
  sections: GitChangeSections | undefined,
  branch: GitBranchDiffSummary | undefined,
  hasTargetBranch: boolean,
): WorkspaceChangeTotals {
  if (!sections || (hasTargetBranch && !branch)) return NO_CHANGES;
  const lines = sumGitChangeLines(sections);
  return {
    files: countUniqueChangedPaths(branch?.files ?? [], sections),
    additions: lines.additions + (branch?.additions ?? 0),
    deletions: lines.deletions + (branch?.deletions ?? 0),
  };
}
