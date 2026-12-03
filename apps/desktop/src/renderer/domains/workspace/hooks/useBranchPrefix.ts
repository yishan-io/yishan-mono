import { usePreference } from "@renderer/domains/preferences";
import type { ProjectWithWorkspaces } from "@shared/contracts/generated/daemon";
import { useQuery } from "@tanstack/react-query";
import { branchQueries } from "../queries/branchQueries";
import { projectPrimaryWorkspace } from "../queries/projectLookups";
import { workspacePreference } from "../queries/workspacePreference";

/** The prefix the branch settings give new branches of this project; "" for none. */
export function useBranchPrefix(project: ProjectWithWorkspaces | undefined): string {
  const { prefixMode = "none", customPrefix = "" } = usePreference(workspacePreference) ?? {};
  const workspaceId = project && prefixMode === "user" ? projectPrimaryWorkspace(project)?.id : undefined;
  const { data: gitUserName = "" } = useQuery(branchQueries.authorName(workspaceId));
  if (prefixMode === "none") return "";
  return toBranchSegment(prefixMode === "user" ? gitUserName : customPrefix);
}

function toBranchSegment(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[\s/]+/g, "-")
    .replace(/[^a-z0-9._-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[.-]+|[.-]+$/g, "");
}
