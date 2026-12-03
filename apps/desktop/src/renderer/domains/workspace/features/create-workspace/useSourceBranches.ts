import type { BranchDropdownGroups } from "@renderer/ui/git/BranchDropdown";
import type { ProjectWithWorkspaces } from "@shared/contracts/generated/daemon";
import { useQuery } from "@tanstack/react-query";
import { projectDefaultBranch, projectPrimaryWorkspace } from "../../project/projectRules";
import { branchQueries } from "../../queries/branchQueries";
import { resolveSourceBranchGroups } from "./createWorkspaceForm";
import { resolveSourceBranchState } from "./workspaceBranchNaming";

const NO_GROUPS: BranchDropdownGroups = { localBranches: [], worktreeBranches: [], remoteBranches: [] };

/** The branches a workspace of this project can start from, and the one to start from by default. */
export function useSourceBranches(project: ProjectWithWorkspaces | undefined): {
  groups: BranchDropdownGroups;
  preferred: string;
  isLoading: boolean;
} {
  const primary = project && projectPrimaryWorkspace(project);
  const checkoutId = primary?.localPath ? primary.id : undefined;
  const { data, isLoading } = useQuery(branchQueries.list(checkoutId));
  if (!project || !checkoutId || isLoading) return { groups: NO_GROUPS, preferred: "", isLoading };

  // Without a branch list, the project's own branch is the only known one.
  const { options, preferred } = resolveSourceBranchState(data?.branches ?? [], projectDefaultBranch(project));
  const groups = resolveSourceBranchGroups({ ...data, branches: options });
  const remoteDefault = groups.remoteBranches.find((branch) => branch === "origin/main" || branch === "origin/master");
  return { groups, preferred: remoteDefault ?? preferred, isLoading };
}

/** Whether a branch is one of those listed. */
export function hasBranch(groups: BranchDropdownGroups, branch: string): boolean {
  return Object.values(groups).some((branches) => branches.includes(branch));
}
