import type { BranchDropdownGroups } from "@renderer/ui/git/BranchDropdown";
import type { GitBranchList } from "@yishan-io/core/daemon/generated";
import { pickSourceBranch } from "@yishan-io/core/git";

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
  return pickSourceBranch(allBranches(groups), projectBranch);
}

export function allBranches(groups: BranchDropdownGroups): string[] {
  return [...groups.localBranches, ...groups.worktreeBranches, ...groups.remoteBranches];
}
