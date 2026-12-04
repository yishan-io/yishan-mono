import type { QueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { queryOptions } from "@tanstack/react-query";

export const memoryQueries = {
  config: (scope: QueryScope) =>
    queryOptions({
      queryKey: [scope, "memory-config"],
      queryFn: async () => {
        const { enabled, model } = await daemonClient.call("memory.getConfig");
        return { enabled, model };
      },
      networkMode: "always",
    }),
};
