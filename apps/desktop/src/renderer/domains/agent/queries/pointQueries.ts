import type { QueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { queryOptions } from "@tanstack/react-query";

export const pointKeys = {
  all: (scope: QueryScope) => [scope, "conversation-points"] as const,
  list: (scope: QueryScope, sessionId: string) => [...pointKeys.all(scope), sessionId] as const,
  config: (scope: QueryScope) => [scope, "conversation-points-config"] as const,
};

/** A chat's points, oldest first; the daemon's change event keeps them current. */
export const pointQueries = {
  list: (scope: QueryScope, sessionId: string) =>
    queryOptions({
      queryKey: pointKeys.list(scope, sessionId),
      queryFn: () => daemonClient.call("points.list", { sessionId }),
      networkMode: "always",
    }),
  config: (scope: QueryScope) =>
    queryOptions({
      queryKey: pointKeys.config(scope),
      queryFn: () => daemonClient.call("points.getConfig"),
      networkMode: "always",
    }),
};
