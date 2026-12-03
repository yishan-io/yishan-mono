import type { QueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { queryOptions } from "@tanstack/react-query";

export const modelQueries = {
  /** The models Pi can run. They follow the signed-in providers, which also change outside the app: always re-read. */
  list: (scope: QueryScope) =>
    queryOptions({
      queryKey: [scope, "models"] as const,
      queryFn: async () => (await daemonClient.call("agent.listModels", { agentKind: "pi" })).models,
      staleTime: 0,
      networkMode: "always",
    }),
};
