import { updateProjectSnapshot } from "@renderer/domains/project";
import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/queryClient";
import { produce } from "immer";
import { workspaceKeys } from "../queries/workspaceQueries";
import type { WorkspaceItem } from "../workspaceTypes";

/**
 * Writes to the cached workspace data. Project workspaces live in the
 * project snapshot (project domain); local folders in their own query. A
 * local change applies at once and cancels a fetch still in flight.
 */

/** Applies a local change to the cached local folders. */
export function updateLocalFolders(recipe: (draft: WorkspaceItem[]) => void): void {
  const queryKey = workspaceKeys.localFolders(getQueryScope());
  void rendererQueryClient.cancelQueries({ queryKey });
  rendererQueryClient.setQueryData<WorkspaceItem[]>(queryKey, (folders) => produce(folders ?? [], recipe));
}

/** Applies a local change to the cached project workspaces. */
export function updateProjectWorkspaces(recipe: (draft: WorkspaceItem[]) => void): void {
  updateProjectSnapshot((draft) => recipe(draft.workspaces));
}

/** Applies a change to one cached workspace or folder, wherever it is kept. */
export function updateWorkspace(workspaceId: string, recipe: (draft: WorkspaceItem) => void): void {
  const apply = (draft: WorkspaceItem[]) => {
    const workspace = draft.find((candidate) => candidate.id === workspaceId);
    if (workspace) recipe(workspace);
  };
  updateProjectWorkspaces(apply);
  updateLocalFolders(apply);
}

/** Removes one cached workspace or folder. */
export function removeWorkspace(workspaceId: string): void {
  const remove = (draft: WorkspaceItem[]) => {
    const index = draft.findIndex((candidate) => candidate.id === workspaceId);
    if (index >= 0) draft.splice(index, 1);
  };
  updateProjectWorkspaces(remove);
  updateLocalFolders(remove);
}
