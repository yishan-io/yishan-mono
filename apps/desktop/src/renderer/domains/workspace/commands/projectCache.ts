import { getQueryScope } from "@renderer/domains/session";
import { fetchLatestQuery, rendererQueryClient } from "@renderer/query/queryClient";
import type { ProjectWithWorkspaces } from "@shared/contracts/generated/daemon";
import { produce } from "immer";
import { projectKeys } from "../queries/projectKeys";
import { projectQueries } from "../queries/projectQueries";

/** Loads the projects of the current scope from the daemon; the latest call wins. */
export function refreshProjects(): Promise<ProjectWithWorkspaces[]> {
  return fetchLatestQuery(projectQueries.listWithWorkspaces(getQueryScope()));
}

/**
 * Applies a local change to the cached projects at once. A fetch still in
 * flight carries data from before the change, so it is cancelled.
 */
export function updateCachedProjects(recipe: (draft: ProjectWithWorkspaces[]) => void): void {
  const queryKey = projectKeys.listWithWorkspaces(getQueryScope());
  void rendererQueryClient.cancelQueries({ queryKey });
  rendererQueryClient.setQueryData<ProjectWithWorkspaces[]>(queryKey, (projects) => produce(projects ?? [], recipe));
}
