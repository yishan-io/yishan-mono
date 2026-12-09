import { getQueryScope } from "@renderer/domains/session";
import { fetchLatestQuery, rendererQueryClient } from "@renderer/query/queryClient";
import { CancelledError } from "@tanstack/react-query";
import type { ProjectWithWorkspaces, WorkspaceRecord } from "@yishan-io/core/daemon/generated";
import { produce } from "immer";
import { projectKeys, projectQueries } from "./projectQueries";

/** Loads and changes the cached workspace data: the projects with their workspaces. */

/**
 * Refetches the projects with their workspaces. A refresh cancels one still
 * in flight (the latest wins), and a local write cancels it too, so a refresh
 * never overwrites a newer write; a cancelled refresh resolves quietly.
 * What follows from the list changing (the selection) is workspaceListSync's job.
 */
export async function refreshWorkspaceLists(): Promise<void> {
  try {
    await refreshProjects();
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

/** Applies a local change to the workspaces of the project that holds this workspace. */
export function updateWorkspaceGroup(workspaceId: string, recipe: (draft: WorkspaceRecord[]) => void): void {
  updateCachedProjects((draft) => {
    const project = draft.find((candidate) => candidate.workspaces.some((workspace) => workspace.id === workspaceId));
    if (project) recipe(project.workspaces);
  });
}

/** Applies a change to one cached workspace. */
export function updateWorkspace(workspaceId: string, recipe: (draft: WorkspaceRecord) => void): void {
  updateWorkspaceGroup(workspaceId, (draft) => {
    const workspace = draft.find((candidate) => candidate.id === workspaceId);
    if (workspace) recipe(workspace);
  });
}

/** Removes one cached workspace. */
export function removeWorkspace(workspaceId: string): void {
  updateWorkspaceGroup(workspaceId, (draft) => {
    const index = draft.findIndex((candidate) => candidate.id === workspaceId);
    if (index >= 0) draft.splice(index, 1);
  });
}
