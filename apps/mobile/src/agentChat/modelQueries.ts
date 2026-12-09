import { queryOptions } from "@tanstack/react-query";

import { getDaemonClient } from "@/connection/connectionActions";
import { daemonQueryKey } from "@/connection/queryKeys";

/** The models the computer's ys agent can use, as the desktop's model menu lists them. */
export function agentModelsQueryOptions(nodeId: string) {
  return queryOptions({
    queryKey: [...daemonQueryKey(nodeId), "agent-models"] as const,
    queryFn: async () => (await getDaemonClient().call("agentSession.listModels")).models,
  });
}
