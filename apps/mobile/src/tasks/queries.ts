import { queryOptions } from "@tanstack/react-query";
import { isForbiddenError, isNotFoundError } from "@yishan-io/core/daemon";

import { getDaemonClient } from "@/connection/connectionActions";
import { TasksUnavailableError } from "@/tasks/errors";
import { taskQueryKeys } from "@/tasks/queryKeys";
import { type TaskDocument, type TaskFilter, taskStatuses } from "@/tasks/taskList";

/** Runs a task read; a daemon that refuses it remotely is too old and needs an update on the computer. */
async function readTasks<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (isForbiddenError(error)) throw new TasksUnavailableError();
    throw error;
  }
}

/** Trying again does not help an old daemon; other failures get two more tries. */
function retryUnlessUnavailable(failureCount: number, error: unknown): boolean {
  return !(error instanceof TasksUnavailableError) && failureCount < 2;
}

/** A project's tasks in one filter, as the desktop's task hub lists them. */
export function taskListQueryOptions(nodeId: string, projectId: string, filter: TaskFilter) {
  return queryOptions({
    queryKey: taskQueryKeys.list(nodeId, projectId, filter),
    queryFn: () =>
      readTasks(async () => {
        const projection = await getDaemonClient().call("localTask.listProjection", {
          projectId,
          status: taskStatuses(filter),
        });
        return projection.tasks;
      }),
    retry: retryUnlessUnavailable,
  });
}

/** One task with its linked workspaces and project. */
export function taskDetailsQueryOptions(nodeId: string, taskId: string) {
  return queryOptions({
    queryKey: taskQueryKeys.details(nodeId, taskId),
    queryFn: () => readTasks(() => getDaemonClient().call("localTask.getDetails", { id: taskId })),
    retry: retryUnlessUnavailable,
  });
}

/** One of a task's documents; one not written yet reads as empty. */
export function taskDocumentQueryOptions(nodeId: string, taskId: string, document: TaskDocument) {
  return queryOptions({
    queryKey: taskQueryKeys.document(nodeId, taskId, document),
    queryFn: () =>
      readTasks(async () => {
        try {
          return (await getDaemonClient().call("localTask.readDocument", { id: taskId, document })).content;
        } catch (error) {
          if (isNotFoundError(error)) return "";
          throw error;
        }
      }),
    retry: retryUnlessUnavailable,
  });
}
