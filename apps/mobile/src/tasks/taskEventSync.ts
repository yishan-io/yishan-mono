import type { QueryClient } from "@tanstack/react-query";
import type { SubscribeDaemonEvent } from "@yishan-io/core/daemon";

import { taskQueryKeys } from "@/tasks/queryKeys";

/** Keeps the task queries of one computer current: a task created or changed there marks them outdated. */
export function startTaskEventSync(nodeId: string, subscribe: SubscribeDaemonEvent, queryClient: QueryClient) {
  return subscribe(
    "localTask.changed",
    () => void queryClient.invalidateQueries({ queryKey: taskQueryKeys.all(nodeId) }),
  );
}
