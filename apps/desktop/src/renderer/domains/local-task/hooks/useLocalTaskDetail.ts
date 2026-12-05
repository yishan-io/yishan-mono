import { useQueryScope } from "@renderer/domains/session";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { findCachedTask, localTaskQueries } from "../queries/localTaskQueries";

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
    initialData: () => (taskId ? findCachedTask(client, scope, taskId) : undefined),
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

/** One Task Context document of a task, such as "plan". */
export function useLocalTaskDocument(taskId: string, document: string) {
  return useQuery(localTaskQueries.document(useQueryScope(), taskId, document));
}
