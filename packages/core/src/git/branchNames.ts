/** The branch name a workspace name suggests; the bare prefix until it is named. */
export function suggestTargetBranch(workspaceName: string, branchPrefix = ""): string {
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

/** The branch to start from: main or master, remote first, else the project's own branch, else any. */
export function pickSourceBranch(branches: string[], projectBranch: string): string {
  const local = projectBranch === "master" ? ["master", "main"] : ["main", "master"];
  const candidates = ["origin/main", "origin/master", ...local, projectBranch];
  return candidates.find((branch) => branches.includes(branch)) ?? branches[0] ?? "";
}
