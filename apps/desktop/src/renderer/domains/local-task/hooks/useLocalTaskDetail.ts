import { useQueryScope } from "@renderer/domains/session";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { findCachedWorkspaceTask, localTaskQueries } from "../queries/localTaskQueries";
import { localTaskStore } from "../state/localTaskStore";

/**
 * One Local Task. A task already loaded by a list shows at once and is
 * refetched in the background.
 */
export function useLocalTask(taskId: string | null | undefined) {
  const scope = useQueryScope();
  const client = useQueryClient();
  return useQuery({
    ...localTaskQueries.task(scope, taskId ?? ""),
    enabled: Boolean(taskId),
    initialData: () =>
      taskId
        ? (localTaskStore.getState().taskById[taskId] ?? findCachedWorkspaceTask(client, scope, taskId))
        : undefined,
    initialDataUpdatedAt: 0,
  });
}

/** The task's detail projection (project and workspace display metadata). */
export function useLocalTaskDetails(taskId: string | null | undefined) {
  return useQuery({ ...localTaskQueries.details(useQueryScope(), taskId ?? ""), enabled: Boolean(taskId) });
}

/** The task's derived Task Context documents. */
export function useLocalTaskContext(taskId: string | null | undefined) {
  return useQuery({ ...localTaskQueries.context(useQueryScope(), taskId ?? ""), enabled: Boolean(taskId) });
}
