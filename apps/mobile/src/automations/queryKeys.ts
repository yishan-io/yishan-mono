import { daemonQueryKey } from "@/connection/queryKeys";

/** Query keys of the automations read from one computer's daemon. */
export const automationQueryKeys = {
  /** Every automation query of the computer; `automation.changed` marks them outdated. */
  all: (nodeId: string) => [...daemonQueryKey(nodeId), "automations"] as const,
  list: (nodeId: string, projectId: string) => [...automationQueryKeys.all(nodeId), "list", projectId] as const,
  details: (nodeId: string, automationId: string) =>
    [...automationQueryKeys.all(nodeId), "details", automationId] as const,
  runs: (nodeId: string, automationId: string) => [...automationQueryKeys.all(nodeId), "runs", automationId] as const,
};
