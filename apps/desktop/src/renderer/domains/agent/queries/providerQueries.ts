import type { QueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { queryOptions } from "@tanstack/react-query";

const PROVIDER_LIST_TIMEOUT_MS = 10_000;

export const providerKeys = {
  list: (scope: QueryScope) => [scope, "agent-providers"] as const,
};

export const providerQueries = {
  /** Providers registered in pi. Credentials also change outside the app (a terminal sign-in), so always re-read. */
  list: (scope: QueryScope) =>
    queryOptions({
      queryKey: providerKeys.list(scope),
      queryFn: async () => (await daemonClient.call("pi.listProviders", undefined, PROVIDER_LIST_TIMEOUT_MS)).providers,
      staleTime: 0,
      networkMode: "always",
    }),
};
