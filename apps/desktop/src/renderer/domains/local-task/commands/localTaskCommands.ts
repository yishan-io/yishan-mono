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

import { runLocalTaskMutation } from "./runLocalTaskMutation";
import { reconcileTaskHubTagFilter } from "./taskHubCommands";
export { setLocalTaskHubFilters, setLocalTaskHubSearchQuery } from "./taskHubCommands";

function buildCreateRequest(input: CreateLocalTaskInput): CreateLocalTaskInput {
  return { ...input, id: input.id ?? generateId() };
}

async function refreshAfterMutation(): Promise<void> {
  await invalidateLocalTaskQueries();
}

/** A task write can add tags; the catalog and counts are covered by the invalidation. */
const refreshAfterTaskMutation = refreshAfterMutation;

const runMutation = runLocalTaskMutation;

/** Shows a written task at once in its detail query; lists follow the invalidation. */
function setTaskData(task: LocalTask): void {
  rendererQueryClient.setQueryData(localTaskKeys.task(getQueryScope(), task.id), task);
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

/** Refetches every cached task, list and detail; the tag catalog is left as written. */
async function invalidateTaskQueries(): Promise<void> {
  const tagCatalogKey = localTaskKeys.tagCatalog(getQueryScope());
  await rendererQueryClient.invalidateQueries({
    queryKey: localTaskKeys.all(getQueryScope()),
    predicate: (query) => query.queryKey[2] !== tagCatalogKey[2],
  });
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

/** Creates a Local Task and refreshes authoritative list projections. */
export async function createLocalTask(input: CreateLocalTaskInput): Promise<LocalTask> {
  return runMutation(async () => {
    const task = await localTaskClient.create(buildCreateRequest(input));
    setTaskData(task);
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
    await Promise.all([reconcileTaskHubTagFilter(), invalidateTaskQueries()]);
    return result;
  });
}

/** Deletes one daemon-owned catalog tag by stable ID and refreshes authoritative tag state. */
export async function deleteLocalTaskTag(id: string): Promise<void> {
  await runMutation(async () => {
    await localTaskClient.deleteTag(id);
    setTagCatalogData((catalog) => removeTagCatalogEntry(catalog, id));
    await Promise.all([reconcileTaskHubTagFilter(), invalidateTaskQueries()]);
  });
}

/** Updates a Local Task status and reconciles loaded lists without a full reload. */
export async function updateLocalTaskStatus(taskId: string, status: LocalTaskStatus): Promise<LocalTask> {
  return runMutation(async () => {
    const task = await localTaskClient.update(taskId, { status });
    setTaskData(task);
    await invalidateLocalTaskQueries();
    return task;
  });
}

/** Updates a Local Task and refreshes authoritative list projections. */
export async function updateLocalTask(taskId: string, input: UpdateLocalTaskInput): Promise<LocalTask> {
  return runMutation(async () => {
    const task = await localTaskClient.update(taskId, input);
    setTaskData(task);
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
  const task = await runMutation(async () => {
    const created = await localTaskClient.create(buildCreateRequest(input));
    setTaskData(created);
    return created;
  });
  try {
    // A separate write, so a failed link shows as the shared mutation error.
    await runMutation(() => localTaskClient.linkWorkspace(task.id, workspaceId));
  } catch (error) {
    await refreshAfterTaskMutation();
    return { status: "created", task, linkError: getErrorMessage(error) };
  }
  await refreshAfterTaskMutation();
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
