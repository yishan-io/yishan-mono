import { type QueryScope, useQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { daemonClient } from "@renderer/transport/daemon";
import type { Tag, Task } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { generateId } from "@shared/ids/generateId";
import { mutationOptions, useMutation } from "@tanstack/react-query";
import { useCallback } from "react";
import { createLocalTask, updateLocalTask } from "../daemon/localTaskDaemonClient";
import { saveTaskHubPreference } from "../daemon/taskHubPreferences";
import type { CreateLocalTaskInput, LocalTaskFilters, LocalTaskStatus, UpdateLocalTaskInput } from "../localTaskTypes";
import {
  localTaskKeys,
  localTaskQueries,
  normalizeHubFilters,
  removeTagCatalogEntry,
  renameTagCatalogEntry,
  upsertTagCatalogEntry,
} from "../queries/localTaskQueries";

/**
 * Local Task writes. Every write runs under one mutation key per scope, so
 * every view sees one busy and error state (useLocalTaskMutationState).
 */

type TagCatalog = Tag[] | undefined;

/** Shows a written task at once in its detail query; lists follow the invalidation. */
function setTaskData(scope: QueryScope, task: Task): void {
  rendererQueryClient.setQueryData(localTaskKeys.task(scope, task.id), task);
}

function setTagCatalogData(scope: QueryScope, update: (catalog: TagCatalog) => TagCatalog): void {
  rendererQueryClient.setQueryData(localTaskKeys.tagCatalog(scope), update);
}

/** Marks every Local Task query of the scope stale; mounted ones refetch. A task write can add tags. */
async function invalidateAll(scope: QueryScope): Promise<void> {
  await rendererQueryClient.invalidateQueries({ queryKey: localTaskKeys.all(scope) });
}

/** Refetches every cached task, list and detail; the tag catalog is left as written. */
async function invalidateTasks(scope: QueryScope): Promise<void> {
  const tagCatalogKey = localTaskKeys.tagCatalog(scope);
  await rendererQueryClient.invalidateQueries({
    queryKey: localTaskKeys.all(scope),
    predicate: (query) => query.queryKey[2] !== tagCatalogKey[2],
  });
}

/** Reloads the saved hub filters after a tag merge or deletion; the daemon rewrites the stored tag IDs. */
async function invalidateHubFilters(scope: QueryScope): Promise<void> {
  await rendererQueryClient.invalidateQueries({ queryKey: localTaskKeys.hubFilters(scope) });
}

async function createTask(scope: QueryScope, input: CreateLocalTaskInput): Promise<Task> {
  const task = await createLocalTask({ ...input, id: input.id ?? generateId() });
  setTaskData(scope, task);
  return task;
}

/** A replacement or an intent evaluated after earlier queued writes and hydration. */
export type TaskHubFilterIntent = LocalTaskFilters | ((current: LocalTaskFilters) => LocalTaskFilters);

/** The result of creating a task and attempting to link it to a workspace. */
export type CreateAndLinkLocalTaskResult =
  | { status: "linked"; task: Task }
  | { status: "created"; task: Task; linkError: string };

/** Mutation options for each Local Task write, keyed by scope. */
export const localTaskMutations = {
  create: (scope: QueryScope) =>
    mutationOptions({
      mutationKey: localTaskKeys.mutation(scope),
      mutationFn: async (input: CreateLocalTaskInput) => {
        const task = await createTask(scope, input);
        await invalidateAll(scope);
        return task;
      },
    }),

  /** Creates without refreshing lists; createAndLink refreshes once after the link. */
  createUnlinked: (scope: QueryScope) =>
    mutationOptions({
      mutationKey: localTaskKeys.mutation(scope),
      mutationFn: (input: CreateLocalTaskInput) => createTask(scope, input),
    }),

  update: (scope: QueryScope) =>
    mutationOptions({
      mutationKey: localTaskKeys.mutation(scope),
      mutationFn: async ({ taskId, input }: { taskId: string; input: UpdateLocalTaskInput }) => {
        const task = await updateLocalTask(taskId, input);
        setTaskData(scope, task);
        await invalidateAll(scope);
        return task;
      },
    }),

  updateStatus: (scope: QueryScope) =>
    mutationOptions({
      mutationKey: localTaskKeys.mutation(scope),
      mutationFn: async ({ taskId, status }: { taskId: string; status: LocalTaskStatus }) => {
        const task = await updateLocalTask(taskId, { status });
        setTaskData(scope, task);
        await invalidateAll(scope);
        return task;
      },
    }),

  linkWorkspace: (scope: QueryScope) =>
    mutationOptions({
      mutationKey: localTaskKeys.mutation(scope),
      mutationFn: async ({ taskId, workspaceId }: { taskId: string; workspaceId: string }) => {
        const link = await daemonClient.call("localTask.linkWorkspace", { taskId, workspaceId });
        await invalidateAll(scope);
        return link;
      },
    }),

  /** Links without refreshing lists; createAndLink refreshes once afterwards. */
  linkWorkspaceUnrefreshed: (scope: QueryScope) =>
    mutationOptions({
      mutationKey: localTaskKeys.mutation(scope),
      mutationFn: ({ taskId, workspaceId }: { taskId: string; workspaceId: string }) =>
        daemonClient.call("localTask.linkWorkspace", { taskId, workspaceId }),
    }),

  unlinkWorkspace: (scope: QueryScope) =>
    mutationOptions({
      mutationKey: localTaskKeys.mutation(scope),
      mutationFn: async (linkId: string) => {
        await daemonClient.call("localTask.unlinkWorkspace", { linkId });
        await invalidateAll(scope);
      },
    }),

  createTag: (scope: QueryScope) =>
    mutationOptions({
      mutationKey: localTaskKeys.mutation(scope),
      mutationFn: async (name: string) => {
        const tag = await daemonClient.call("localTask.createTag", { name });
        setTagCatalogData(scope, (catalog) => upsertTagCatalogEntry(catalog, tag));
        return tag;
      },
    }),

  renameTag: (scope: QueryScope) =>
    mutationOptions({
      mutationKey: localTaskKeys.mutation(scope),
      mutationFn: async ({ id, name }: { id: string; name: string }) => {
        const result = await daemonClient.call("localTask.renameTag", { id, name });
        setTagCatalogData(scope, (catalog) => renameTagCatalogEntry(catalog, result.tag, result.removedTagId));
        await Promise.all([invalidateHubFilters(scope), invalidateTasks(scope)]);
        return result;
      },
    }),

  deleteTag: (scope: QueryScope) =>
    mutationOptions({
      mutationKey: localTaskKeys.mutation(scope),
      mutationFn: async (id: string) => {
        await daemonClient.call("localTask.deleteTag", { id });
        setTagCatalogData(scope, (catalog) => removeTagCatalogEntry(catalog, id));
        await Promise.all([invalidateHubFilters(scope), invalidateTasks(scope)]);
      },
    }),

  updateTagColor: (scope: QueryScope) =>
    mutationOptions({
      mutationKey: localTaskKeys.mutation(scope),
      mutationFn: async ({ id, color }: { id: string; color: string | null }) => {
        const entry = await daemonClient.call("localTask.updateTagColor", { id, color });
        setTagCatalogData(scope, (catalog) => upsertTagCatalogEntry(catalog, entry));
        // The RPC already succeeded; the refetch is best effort and keeps the entry if it fails.
        await rendererQueryClient.invalidateQueries({ queryKey: localTaskKeys.tagCatalog(scope) });
      },
    }),

  /**
   * Applies a filter intent. Writes of one scope run one at a time, so each
   * intent sees the result of the one before it. With an organization only the
   * daemon-acknowledged filters are published; without one they stay in memory.
   */
  setHubFilters: (scope: QueryScope) => {
    const filtersKey = localTaskKeys.hubFilters(scope);
    return mutationOptions({
      mutationKey: localTaskKeys.mutation(scope),
      scope: { id: JSON.stringify(filtersKey) },
      mutationFn: async (intent: TaskHubFilterIntent) => {
        const current = await rendererQueryClient.ensureQueryData(localTaskQueries.hubFilters(scope));
        const next = typeof intent === "function" ? intent(current) : intent;
        if (next === current) return;
        if (!scope.organizationId) {
          rendererQueryClient.setQueryData(filtersKey, normalizeHubFilters(next));
          return;
        }
        const saved = await saveTaskHubPreference(scope.organizationId, normalizeHubFilters(next));
        rendererQueryClient.setQueryData(filtersKey, normalizeHubFilters(saved.filters));
      },
    });
  },
};

export function useCreateLocalTask() {
  return useMutation(localTaskMutations.create(useQueryScope()));
}

export function useUpdateLocalTask() {
  return useMutation(localTaskMutations.update(useQueryScope()));
}

export function useUpdateLocalTaskStatus() {
  return useMutation(localTaskMutations.updateStatus(useQueryScope()));
}

export function useLinkLocalTaskWorkspace() {
  return useMutation(localTaskMutations.linkWorkspace(useQueryScope()));
}

export function useUnlinkLocalTaskWorkspace() {
  return useMutation(localTaskMutations.unlinkWorkspace(useQueryScope()));
}

export function useCreateLocalTaskTag() {
  return useMutation(localTaskMutations.createTag(useQueryScope()));
}

export function useRenameLocalTaskTag() {
  return useMutation(localTaskMutations.renameTag(useQueryScope()));
}

export function useDeleteLocalTaskTag() {
  return useMutation(localTaskMutations.deleteTag(useQueryScope()));
}

export function useUpdateLocalTaskTagColor() {
  return useMutation(localTaskMutations.updateTagColor(useQueryScope()));
}

/** Applies a Task Hub filter intent; a failed save keeps the previous filters and shows as the shared error. */
export function useSetLocalTaskHubFilters(): (intent: TaskHubFilterIntent) => Promise<void> {
  const { mutateAsync } = useMutation(localTaskMutations.setHubFilters(useQueryScope()));
  return useCallback(
    (intent) => mutateAsync(intent).catch((error: unknown) => console.error("Failed to save Task Hub filters", error)),
    [mutateAsync],
  );
}

/**
 * Creates a Local Task and links it to a workspace as two writes, so a failed
 * link shows as the shared error while the created task is kept.
 */
export function useCreateAndLinkLocalTask(): (
  input: CreateLocalTaskInput,
  workspaceId: string,
) => Promise<CreateAndLinkLocalTaskResult> {
  const scope = useQueryScope();
  const { mutateAsync: create } = useMutation(localTaskMutations.createUnlinked(scope));
  const { mutateAsync: link } = useMutation(localTaskMutations.linkWorkspaceUnrefreshed(scope));
  return useCallback(
    async (input, workspaceId) => {
      const task = await create(input);
      try {
        await link({ taskId: task.id, workspaceId });
      } catch (error) {
        await invalidateAll(scope);
        return { status: "created", task, linkError: getErrorMessage(error) };
      }
      await invalidateAll(scope);
      return { status: "linked", task };
    },
    [create, link, scope],
  );
}
