import { updateCachedProjects } from "@renderer/domains/project";
import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/queryClient";
import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { produce } from "immer";
import { workspaceKeys } from "../queries/workspaceQueries";

/**
 * Writes to the cached workspace data. Project workspaces live in the cached
 * projects (project domain); local folders in their own query. A local change
 * applies at once and cancels a fetch still in flight.
 */

/** Applies a local change to the cached local folders. */
export function updateLocalFolders(recipe: (draft: WorkspaceRecord[]) => void): void {
  const queryKey = workspaceKeys.localFolders(getQueryScope());
  void rendererQueryClient.cancelQueries({ queryKey });
  rendererQueryClient.setQueryData<WorkspaceRecord[]>(queryKey, (folders) => produce(folders ?? [], recipe));
}

/** Applies a local change to the workspaces of each cached project. */
export function updateProjectWorkspaces(recipe: (draft: WorkspaceRecord[]) => void): void {
  updateCachedProjects((draft) => {
    for (const project of draft) recipe(project.workspaces);
  });
}

/** Applies a local change to the list that holds this workspace: its project's workspaces, or the local folders. */
export function updateWorkspaceGroup(workspaceId: string, recipe: (draft: WorkspaceRecord[]) => void): void {
  updateCachedProjects((draft) => {
    const project = draft.find((candidate) => candidate.workspaces.some((workspace) => workspace.id === workspaceId));
    if (project) recipe(project.workspaces);
  });
  updateLocalFolders((draft) => {
    if (draft.some((workspace) => workspace.id === workspaceId)) recipe(draft);
  });
}

/** Applies a change to one cached workspace or folder, wherever it is kept. */
export function updateWorkspace(workspaceId: string, recipe: (draft: WorkspaceRecord) => void): void {
  updateWorkspaceGroup(workspaceId, (draft) => {
    const workspace = draft.find((candidate) => candidate.id === workspaceId);
    if (workspace) recipe(workspace);
  });
}

/** Removes one cached workspace or folder. */
export function removeWorkspace(workspaceId: string): void {
  updateWorkspaceGroup(workspaceId, (draft) => {
    const index = draft.findIndex((candidate) => candidate.id === workspaceId);
    if (index >= 0) draft.splice(index, 1);
  });
}
