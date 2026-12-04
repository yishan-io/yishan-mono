import type { BranchDropdownGroups } from "@renderer/ui/git/BranchDropdown";
import type { GitBranchList } from "@shared/contracts/generated/daemon";

const MAIN_BRANCHES = ["main", "master", "origin/main", "origin/master"];

/** The daemon's branch groups, sorted there, with main and master moved to the top. */
export function groupSourceBranches(list: Partial<GitBranchList>): BranchDropdownGroups {
  return {
    localBranches: mainFirst(list.localBranches ?? []),
    worktreeBranches: mainFirst(list.worktreeBranches ?? []),
    remoteBranches: mainFirst(list.remoteBranches ?? []),
  };
}

function mainFirst(branches: string[]): string[] {
  const isMain = (branch: string) => MAIN_BRANCHES.includes(branch);
  return [...branches.filter(isMain), ...branches.filter((branch) => !isMain(branch))];
}

/** The branch to start from: main or master, remote first, else the project's own branch, else any. */
export function defaultSourceBranch(groups: BranchDropdownGroups, projectBranch: string): string {
  const branches = allBranches(groups);
  const local = projectBranch === "master" ? ["master", "main"] : ["main", "master"];
  const candidates = ["origin/main", "origin/master", ...local, projectBranch];
  return candidates.find((branch) => branches.includes(branch)) ?? branches[0] ?? "";
}

export function allBranches(groups: BranchDropdownGroups): string[] {
  return [...groups.localBranches, ...groups.worktreeBranches, ...groups.remoteBranches];
}
