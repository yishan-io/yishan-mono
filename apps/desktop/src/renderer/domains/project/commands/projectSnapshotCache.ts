import { getQueryScope } from "@renderer/domains/session";
import { fetchLatestQuery, rendererQueryClient } from "@renderer/queryClient";
import { produce } from "immer";
import { projectKeys, projectQueries } from "../queries/projectQueries";
import { EMPTY_PROJECT_SNAPSHOT, type ProjectSnapshot } from "../queries/projectSnapshot";

/** Loads the project snapshot of the current scope from the daemon; the latest call wins. */
export function refreshProjectSnapshot(): Promise<ProjectSnapshot> {
  return fetchLatestQuery(projectQueries.listWithWorkspaces(getQueryScope()));
}

/**
 * Applies a local change to the cached project snapshot at once. A fetch
 * still in flight carries data from before the change, so it is cancelled.
 */
export function updateProjectSnapshot(recipe: (draft: ProjectSnapshot) => void): void {
  const queryKey = projectKeys.listWithWorkspaces(getQueryScope());
  void rendererQueryClient.cancelQueries({ queryKey });
  rendererQueryClient.setQueryData<ProjectSnapshot>(queryKey, (snapshot) =>
    produce(snapshot ?? EMPTY_PROJECT_SNAPSHOT, recipe),
  );
}
