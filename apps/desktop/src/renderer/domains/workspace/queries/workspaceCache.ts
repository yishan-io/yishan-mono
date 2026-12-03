import { getQueryScope } from "@renderer/domains/session";
import { fetchLatestQuery, rendererQueryClient } from "@renderer/query/queryClient";
import type { ProjectWithWorkspaces, WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { CancelledError } from "@tanstack/react-query";
import { produce } from "immer";
import { projectKeys, projectQueries } from "./projectQueries";
import { workspaceKeys, workspaceQueries } from "./workspaceQueries";

/**
 * Loads and changes the cached workspace data: projects with their workspaces
 * in one query, local folders in another.
 */

/**
 * Refetches the two lists the workspace list is made of: the projects with
 * their workspaces, and the local folders. A refresh cancels one still in
 * flight (the latest wins), and a local write cancels it too, so a refresh
 * never overwrites a newer write; a cancelled refresh resolves quietly.
 * What follows from the list changing (the selection) is workspaceListSync's job.
 */
export async function refreshWorkspaceLists(): Promise<void> {
  try {
    await Promise.all([refreshProjects(), fetchLatestQuery(workspaceQueries.localFolders(getQueryScope()))]);
  } catch (error) {
    if (error instanceof CancelledError) return;
    throw error;
  }
}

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

/** Applies a local change to the cached local folders. */
export function updateLocalFolders(recipe: (draft: WorkspaceRecord[]) => void): void {
  const queryKey = workspaceKeys.localFolders(getQueryScope());
  void rendererQueryClient.cancelQueries({ queryKey });
  rendererQueryClient.setQueryData<WorkspaceRecord[]>(queryKey, (folders) => produce(folders ?? [], recipe));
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
