/** The branch name a workspace name suggests; the bare prefix until it is named. */
export function suggestTargetBranch(workspaceName: string, branchPrefix: string): string {
  return workspaceName.trim() ? toBranchName(`${branchPrefix}${workspaceName.trim()}`) : branchPrefix;
}

function toBranchName(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9/-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/\/{2,}/g, "/")
    .replace(/^[-/]+/, "")
    .slice(0, 64)
    .replace(/[-/]+$/, "");
}

/** Whether a branch can be created: not empty, and not a prefix such as "team/". */
export function isCompleteBranch(branch: string): boolean {
  return Boolean(branch) && !branch.endsWith("/");
}
