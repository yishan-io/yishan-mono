import { getQueryScope } from "@renderer/domains/session";
import { activateWorkspace, openTab } from "@renderer/domains/workbench";
import { resolveLocalWorkspaceIdForProject, workspaceStore } from "@renderer/domains/workspace";
import { rendererQueryClient } from "@renderer/queryClient";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { generateId } from "@shared/ids/generateId";
import { localTaskClient } from "../daemon/localTaskDaemonClient";
import type {
  CreateLocalTaskInput,
  LocalTask,
  LocalTaskContextFileName,
  LocalTaskStatus,
  LocalTaskTagCatalogEntry,
  LocalTaskTagRenameResult,
  LocalTaskWorkspaceLink,
  UpdateLocalTaskInput,
} from "../localTaskTypes";
import {
  localTaskKeys,
  removeTagCatalogEntry,
  renameTagCatalogEntry,
  taskIdsForContextChanges,
  upsertTagCatalogEntry,
} from "../queries/localTaskQueries";
import { localTaskStore } from "../state/localTaskStore";

import { reconcileTaskHubTagFilter, refreshLocalTaskHub } from "./taskHubCommands";
export { refreshLocalTaskHub, setLocalTaskHubFilters, setLocalTaskHubSearchQuery } from "./taskHubCommands";

function buildCreateRequest(input: CreateLocalTaskInput): CreateLocalTaskInput {
  return { ...input, id: input.id ?? generateId() };
}

async function refreshAfterMutation(): Promise<void> {
  const workspaceId = localTaskStore.getState().selectedWorkspaceId;
  await Promise.all([
    invalidateLocalTaskQueries(),
    refreshLocalTaskHub(),
    workspaceId ? refreshSelectedWorkspaceTasks(workspaceId) : Promise.resolve(),
  ]);
}

/** A task write can add tags; the catalog and counts are covered by the invalidation. */
const refreshAfterTaskMutation = refreshAfterMutation;

async function runMutation<T>(operation: () => Promise<T>): Promise<T> {
  localTaskStore.getState().beginMutation();
  try {
    const mutationResult = await operation();
    localTaskStore.getState().finishMutation();
    return mutationResult;
  } catch (error) {
    localTaskStore.getState().finishMutation(getErrorMessage(error));
    throw error;
  }
}

type TagCatalog = LocalTaskTagCatalogEntry[] | undefined;

function setTagCatalogData(update: (catalog: TagCatalog) => TagCatalog): void {
  rendererQueryClient.setQueryData(localTaskKeys.tagCatalog(getQueryScope()), update);
}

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

/** Refreshes tasks and historical links for the selected local workspace. */
export async function refreshSelectedWorkspaceTasks(workspaceId?: string): Promise<void> {
  const selectedWorkspaceId = workspaceId ?? localTaskStore.getState().selectedWorkspaceId;
  if (!selectedWorkspaceId) return;
  const requestId = localTaskStore.getState().beginWorkspaceLoad(selectedWorkspaceId);
  try {
    const [tasks, links] = await Promise.all([
      localTaskClient.list({ workspaceId: selectedWorkspaceId }),
      localTaskClient.listWorkspaceLinks(selectedWorkspaceId),
    ]);
    localTaskStore.getState().setWorkspaceData(requestId, selectedWorkspaceId, tasks, links);
  } catch (error) {
    localTaskStore.getState().setWorkspaceError(requestId, selectedWorkspaceId, getErrorMessage(error));
  }
}

/** Selects a local workspace and loads its Local Task relationships. */
export async function selectLocalTaskWorkspace(workspaceId: string | null): Promise<void> {
  if (!workspaceId) {
    localTaskStore.getState().clearSelectedWorkspace();
    return;
  }
  await refreshSelectedWorkspaceTasks(workspaceId);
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

/** Loads a dedicated projection of tasks that can be linked to one workspace. */
export async function loadLocalTaskLinkCandidates(workspaceId: string): Promise<void> {
  const requestId = localTaskStore.getState().beginLinkCandidateLoad(workspaceId);
  try {
    const [tasks, links] = await Promise.all([localTaskClient.list(), localTaskClient.listWorkspaceLinks(workspaceId)]);
    const currentlyLinkedTaskIds = new Set(
      links
        .filter((link) => link.workspaceId === workspaceId && link.unlinkedAt === null)
        .map((link) => link.localTaskId),
    );
    localTaskStore.getState().setLinkCandidates(
      requestId,
      workspaceId,
      tasks.filter((task) => !currentlyLinkedTaskIds.has(task.id)),
    );
  } catch (error) {
    localTaskStore.getState().setLinkCandidateError(requestId, workspaceId, getErrorMessage(error));
  }
}

/** Creates a Local Task and refreshes authoritative list projections. */
export async function createLocalTask(input: CreateLocalTaskInput): Promise<LocalTask> {
  return runMutation(async () => {
    const task = await localTaskClient.create(buildCreateRequest(input));
    localTaskStore.getState().upsertTaskEntity(task);
    await refreshAfterTaskMutation();
    return task;
  });
}

/** Sets or clears a global tag color and refreshes the authoritative catalog. */
export async function updateLocalTaskTagColor(id: string, color: string | null): Promise<void> {
  await runMutation(async () => {
    const updatedCatalogEntry = await localTaskClient.updateTagColor(id, color);
    setTagCatalogData((catalog) => upsertTagCatalogEntry(catalog, updatedCatalogEntry));
    // The RPC already succeeded; the refetch is best effort and keeps the entry if it fails.
    await refreshLocalTaskTagCatalog();
  });
}

/** Creates one daemon-owned catalog tag and refreshes authoritative tag state. */
export async function createLocalTaskTag(name: string): Promise<LocalTaskTagCatalogEntry> {
  return runMutation(async () => {
    const tag = await localTaskClient.createTag(name);
    setTagCatalogData((catalog) => upsertTagCatalogEntry(catalog, tag));
    return tag;
  });
}

/** Renames one daemon-owned catalog tag by stable ID and refreshes authoritative tag state. */
export async function renameLocalTaskTag(id: string, name: string): Promise<LocalTaskTagRenameResult> {
  return runMutation(async () => {
    const result = await localTaskClient.renameTag(id, name);
    const removedTagId = result.removedTagId ?? id;
    setTagCatalogData((catalog) => renameTagCatalogEntry(catalog, result.tag, result.removedTagId));
    localTaskStore.getState().reconcileTaskTagRefs(removedTagId, result.tag);
    await reconcileTaskHubTagFilter(removedTagId, result.tag.id);
    return result;
  });
}

/** Deletes one daemon-owned catalog tag by stable ID and refreshes authoritative tag state. */
export async function deleteLocalTaskTag(id: string): Promise<void> {
  await runMutation(async () => {
    await localTaskClient.deleteTag(id);
    setTagCatalogData((catalog) => removeTagCatalogEntry(catalog, id));
    localTaskStore.getState().reconcileTaskTagRefs(id);
    await reconcileTaskHubTagFilter(id);
  });
}

/** Updates a Local Task status and reconciles loaded lists without a full reload. */
export async function updateLocalTaskStatus(taskId: string, status: LocalTaskStatus): Promise<LocalTask> {
  return runMutation(async () => {
    const task = await localTaskClient.update(taskId, { status });
    const { linkCandidateWorkspaceId, workspaceId } = localTaskStore.getState().invalidateTaskListProjections();
    localTaskStore.getState().reconcileTaskStatus(task);
    await Promise.all([
      invalidateLocalTaskQueries(),
      workspaceId ? refreshSelectedWorkspaceTasks(workspaceId) : Promise.resolve(),
      linkCandidateWorkspaceId ? loadLocalTaskLinkCandidates(linkCandidateWorkspaceId) : Promise.resolve(),
    ]);
    return task;
  });
}

/** Updates a Local Task and refreshes authoritative list projections. */
export async function updateLocalTask(taskId: string, input: UpdateLocalTaskInput): Promise<LocalTask> {
  return runMutation(async () => {
    const task = await localTaskClient.update(taskId, input);
    localTaskStore.getState().upsertTaskEntity(task);
    await refreshAfterTaskMutation();
    return task;
  });
}

/** Links a Local Task to a workspace and refreshes affected projections. */
export async function linkLocalTaskWorkspace(taskId: string, workspaceId: string): Promise<LocalTaskWorkspaceLink> {
  return runMutation(async () => {
    const link = await localTaskClient.linkWorkspace(taskId, workspaceId);
    await refreshAfterMutation();
    return link;
  });
}

/** Unlinks a workspace relationship and refreshes affected projections. */
export async function unlinkLocalTaskWorkspace(linkId: string): Promise<void> {
  await runMutation(async () => {
    await localTaskClient.unlinkWorkspace(linkId);
    await refreshAfterMutation();
  });
}

/** The result of creating a task and attempting to link it to a workspace. */
export type CreateAndLinkLocalTaskResult =
  | { status: "linked"; task: LocalTask }
  | { status: "created"; task: LocalTask; linkError: string };

/** Creates a Local Task and retains explicit partial success when workspace linking fails. */
export async function createAndLinkLocalTask(
  input: CreateLocalTaskInput,
  workspaceId: string,
): Promise<CreateAndLinkLocalTaskResult> {
  localTaskStore.getState().beginMutation();
  let task: LocalTask;
  try {
    task = await localTaskClient.create(buildCreateRequest(input));
    localTaskStore.getState().upsertTaskEntity(task);
  } catch (error) {
    localTaskStore.getState().finishMutation(getErrorMessage(error));
    throw error;
  }

  try {
    await localTaskClient.linkWorkspace(task.id, workspaceId);
  } catch (error) {
    const linkError = getErrorMessage(error);
    await refreshAfterTaskMutation();
    localTaskStore.getState().finishMutation(linkError);
    return { status: "created", task, linkError };
  }

  await refreshAfterTaskMutation();
  localTaskStore.getState().finishMutation();
  return { status: "linked", task };
}

const TASK_CONTEXT_RELATIVE_ROOT = ".my-context/task-context";

/** Opens an existing Task Context document in a tab for the selected workspace. */
export function openLocalTaskContextFile(
  workspaceId: string,
  taskId: string,
  fileName: LocalTaskContextFileName,
): void {
  openTab({ workspaceId, kind: "file", path: `${TASK_CONTEXT_RELATIVE_ROOT}/${taskId}/${fileName}` });
}

/** Selects which workspace-linked Local Task is shown in the details panel. */
export function selectWorkspaceLocalTask(taskId: string): void {
  localTaskStore.getState().selectWorkspaceTask(taskId);
}

/** Activates an active workspace shown by a Local Task detail projection. */
export function navigateToLocalTaskWorkspace(workspaceId: string, projectId: string): void {
  activateWorkspace({ workspaceId, projectId });
}

/** Activates a project's hydrated local primary workspace from Local Task details. */
export function navigateToLocalTaskProject(projectId: string): void {
  const workspaceId = resolveLocalWorkspaceIdForProject(workspaceStore.getState().workspaces, projectId);
  if (workspaceId) activateWorkspace({ workspaceId, projectId });
}
