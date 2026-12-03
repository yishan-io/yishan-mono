import type { BranchDropdownGroups } from "@renderer/ui/git/BranchDropdown";
import type { ProjectWithWorkspaces } from "@shared/contracts/generated/daemon";
import { useQuery } from "@tanstack/react-query";
import { projectDefaultBranch, projectPrimaryWorkspace } from "../../project/projectRules";
import { branchQueries } from "../../queries/branchQueries";
import { defaultSourceBranch, groupSourceBranches } from "./sourceBranches";

const NO_GROUPS = groupSourceBranches({});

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

  const projectBranch = projectDefaultBranch(project) || "main";
  // Without a branch list, the project's own branch is the only known one.
  const groups = groupSourceBranches(data?.branches.length ? data : { localBranches: [projectBranch] });
  return { groups, preferred: defaultSourceBranch(groups, projectBranch), isLoading };
}
