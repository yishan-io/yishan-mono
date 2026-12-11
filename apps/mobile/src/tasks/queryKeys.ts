import { daemonQueryKey } from "@/connection/queryKeys";
import type { TaskDocument, TaskFilter } from "@/tasks/taskList";

/** Query keys of the Local Tasks read from one computer's daemon. */
export const taskQueryKeys = {
  /** Every task query of the computer; `localTask.changed` marks them outdated. */
  all: (nodeId: string) => [...daemonQueryKey(nodeId), "tasks"] as const,
  list: (nodeId: string, projectId: string, filter: TaskFilter) =>
    [...taskQueryKeys.all(nodeId), "list", projectId, filter] as const,
  details: (nodeId: string, taskId: string) => [...taskQueryKeys.all(nodeId), "details", taskId] as const,
  document: (nodeId: string, taskId: string, document: TaskDocument) =>
    [...taskQueryKeys.all(nodeId), "document", taskId, document] as const,
};
