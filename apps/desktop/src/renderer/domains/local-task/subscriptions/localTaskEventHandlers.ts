import { getQueryScope } from "@renderer/domains/session";
import { getContextLinkName } from "@renderer/platform/platform";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { type SubscribeDaemonEvent, subscribeDaemonEvent } from "@renderer/transport/daemon/events";
import { localTaskKeys } from "../queries/localTaskQueries";

/** Refetches Local Task data when the daemon reports a change; returns one teardown. `subscribe` is faked in tests. */
export function startLocalTaskEventHandlers(subscribe: SubscribeDaemonEvent = subscribeDaemonEvent): () => void {
  const stops = [
    subscribe("localTask.changed", () => {
      void rendererQueryClient.invalidateQueries({ queryKey: localTaskKeys.all(getQueryScope()) });
    }),
    // Task Context documents live in the workspace's context link tree.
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

/**
 * The task ids whose Task Context documents a file change touched, or null
 * when the change carries no paths and every context may have changed.
 */
function taskIdsForContextChanges(changedRelativePaths: string[] | undefined): string[] | null {
  if (!changedRelativePaths || changedRelativePaths.length === 0) return null;
  const taskContextPrefix = `${getContextLinkName()}/task-context/`;
  const taskIds = new Set<string>();
  for (const changedPath of changedRelativePaths) {
    const normalizedPath = changedPath.replaceAll("\\", "/").replace(/^\.\//, "");
    if (!normalizedPath.startsWith(taskContextPrefix)) continue;
    const taskId = normalizedPath.slice(taskContextPrefix.length).split("/")[0];
    if (taskId) taskIds.add(taskId);
  }
  return [...taskIds];
}
