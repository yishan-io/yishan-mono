import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { type SubscribeDaemonEvent, subscribeDaemonEvent } from "@renderer/transport/daemon/events";
import { localTaskKeys } from "../queries/localTaskQueries";

/** Refetches Local Task data when the daemon reports a change; returns one teardown. `subscribe` is faked in tests. */
export function startLocalTaskEventHandlers(subscribe: SubscribeDaemonEvent = subscribeDaemonEvent): () => void {
  const stops = [
    subscribe("localTask.changed", () => {
      void rendererQueryClient.invalidateQueries({ queryKey: localTaskKeys.all(getQueryScope()) });
    }),
    // Task Context documents live in the workspace's .my-context tree.
    subscribe("workspace.files.changed", ({ changedRelativePaths }) => {
      refetchTaskContexts(taskIdsForContextChanges(changedRelativePaths));
    }),
  ];
  return () => {
    for (const stop of stops) stop();
  };
}

function refetchTaskContexts(taskIds: string[] | null): void {
  const scope = getQueryScope();
  const queryKeys = taskIds?.map((id) => localTaskKeys.context(scope, id)) ?? [localTaskKeys.contexts(scope)];
  for (const queryKey of queryKeys) void rendererQueryClient.invalidateQueries({ queryKey });
}

const TASK_CONTEXT_PREFIX = ".my-context/task-context/";

/**
 * The task ids whose Task Context documents a file change touched, or null
 * when the change carries no paths and every context may have changed.
 */
function taskIdsForContextChanges(changedRelativePaths: string[] | undefined): string[] | null {
  if (!changedRelativePaths || changedRelativePaths.length === 0) return null;
  const taskIds = new Set<string>();
  for (const changedPath of changedRelativePaths) {
    const normalizedPath = changedPath.replaceAll("\\", "/").replace(/^\.\//, "");
    if (!normalizedPath.startsWith(TASK_CONTEXT_PREFIX)) continue;
    const taskId = normalizedPath.slice(TASK_CONTEXT_PREFIX.length).split("/")[0];
    if (taskId) taskIds.add(taskId);
  }
  return [...taskIds];
}
