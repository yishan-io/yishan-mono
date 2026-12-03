import type { ProjectWithWorkspaces } from "@shared/contracts/generated/daemon";
import { useQuery } from "@tanstack/react-query";
import { resolveGitBranchPrefix } from "../branch-naming/branchPrefix";
import { projectPrimaryWorkspace } from "../project/projectRules";
import { branchQueries } from "../queries/branchQueries";
import { workspaceSettingsStore } from "../state/workspaceSettingsStore";

/** The prefix the branch settings give new branches of this project; "" for none. */
export function useBranchPrefix(project: ProjectWithWorkspaces | undefined): string {
  const prefixMode = workspaceSettingsStore((state) => state.prefixMode);
  const customPrefix = workspaceSettingsStore((state) => state.customPrefix);
  const workspaceId = project && prefixMode === "user" ? projectPrimaryWorkspace(project)?.id : undefined;
  const { data: gitUserName = "" } = useQuery(branchQueries.authorName(workspaceId));
  return resolveGitBranchPrefix({ prefixMode, customPrefix, gitUserName });
}
