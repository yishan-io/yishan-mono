import { openWorkspaceFile } from "@renderer/domains/files";
import { getQueryScope } from "@renderer/domains/session";
import { getWorkspaces, workspaceStore } from "@renderer/domains/workspace";
import { rendererQueryClient } from "@renderer/query/queryClient";
import type { LocalTaskContextFileName } from "../localTaskTypes";
import { localTaskKeys, taskIdsForContextChanges } from "../queries/localTaskQueries";

/**
 * Local Task cache refreshes driven by daemon events, and navigation from
 * Local Task views. Writes live in hooks/useLocalTaskMutations.
 */

/** Refetches the daemon-owned tag catalog. */
export async function refreshLocalTaskTagCatalog(): Promise<void> {
  await rendererQueryClient.invalidateQueries({ queryKey: localTaskKeys.tagCatalog(getQueryScope()) });
}

/** Marks every Local Task query of the current scope stale; mounted ones refetch. */
export async function invalidateLocalTaskQueries(): Promise<void> {
  await rendererQueryClient.invalidateQueries({ queryKey: localTaskKeys.all(getQueryScope()) });
}

/** Refetches the progressing Local Task count used by app-level indicators. */
export async function refreshProgressingLocalTaskCount(): Promise<void> {
  await rendererQueryClient.invalidateQueries({ queryKey: localTaskKeys.progressingCount(getQueryScope()) });
}

/** Refetches one task's Task Context documents. */
export async function refreshLocalTaskContext(taskId: string): Promise<void> {
  await rendererQueryClient.invalidateQueries({ queryKey: localTaskKeys.context(getQueryScope(), taskId) });
}

/**
 * Refetches the Task Context documents a workspace file change touched; a
 * change without paths may have touched any of them.
 */
export async function refreshLocalTaskContextsForFileChanges(changedRelativePaths?: string[]): Promise<void> {
  const scope = getQueryScope();
  const taskIds = taskIdsForContextChanges(changedRelativePaths);
  if (taskIds === null) {
    await rendererQueryClient.invalidateQueries({ queryKey: localTaskKeys.contexts(scope) });
    return;
  }
  await Promise.all(taskIds.map((taskId) => refreshLocalTaskContext(taskId)));
}

const TASK_CONTEXT_RELATIVE_ROOT = ".my-context/task-context";

/** Opens an existing Task Context document in a tab for the selected workspace. */
export function openLocalTaskContextFile(
  workspaceId: string,
  taskId: string,
  fileName: LocalTaskContextFileName,
): void {
  openWorkspaceFile({ workspaceId, path: `${TASK_CONTEXT_RELATIVE_ROOT}/${taskId}/${fileName}` });
}

/** Activates a project's hydrated local primary workspace from Local Task details. */
export function navigateToLocalTaskProject(projectId: string): void {
  const workspaceId = getWorkspaces().find(
    (workspace) => workspace.kind === "primary" && workspace.projectId === projectId,
  )?.id;
  if (workspaceId) workspaceStore.getState().activateWorkspace({ workspaceId, projectId });
}
