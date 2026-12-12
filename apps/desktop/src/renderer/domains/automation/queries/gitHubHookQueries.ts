import type { QueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { queryOptions } from "@tanstack/react-query";

export const gitHubHookKeys = {
  list: (scope: QueryScope) => [scope, "gitHubHook", "list"] as const,
  senders: (scope: QueryScope) => [scope, "gitHubHook", "senders"] as const,
};

export const gitHubHookQueries = {
  /** The GitHub repositories of the user's projects, each with the state of its webhook as last known. */
  list: (scope: QueryScope) =>
    queryOptions({
      queryKey: gitHubHookKeys.list(scope),
      queryFn: () => daemonClient.call("githubHook.list"),
      staleTime: 0,
    }),
  /** The GitHub users whose events may start automations. */
  senders: (scope: QueryScope) =>
    queryOptions({
      queryKey: gitHubHookKeys.senders(scope),
      queryFn: () => daemonClient.call("githubHook.getSenders"),
    }),
};
