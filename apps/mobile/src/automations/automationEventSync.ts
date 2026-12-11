import type { QueryClient } from "@tanstack/react-query";
import type { SubscribeDaemonEvent } from "@yishan-io/core/daemon";

import { automationQueryKeys } from "@/automations/queryKeys";

/** Keeps the automation queries of one computer current: a change to an automation or its runs marks them outdated. */
export function startAutomationEventSync(nodeId: string, subscribe: SubscribeDaemonEvent, queryClient: QueryClient) {
  return subscribe(
    "automation.changed",
    () => void queryClient.invalidateQueries({ queryKey: automationQueryKeys.all(nodeId) }),
  );
}
