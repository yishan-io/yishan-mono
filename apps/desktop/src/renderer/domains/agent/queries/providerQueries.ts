import type { QueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { queryOptions } from "@tanstack/react-query";

const PROVIDER_LIST_TIMEOUT_MS = 10_000;

/** A provider the Yishan agent can use; an "ambient" credential comes from the environment, not from storage. */
export type ProviderCredential = { provider: string; type: "api_key" | "oauth" | "ambient" };

export const providerKeys = {
  list: (scope: QueryScope) => [scope, "agent-providers"] as const,
};

export const providerQueries = {
  /** Providers that have a credential. The environment also changes outside the app, so always re-read. */
  list: (scope: QueryScope) =>
    queryOptions({
      queryKey: providerKeys.list(scope),
      queryFn: listProviderCredentials,
      staleTime: 0,
      networkMode: "always",
    }),
};

async function listProviderCredentials(): Promise<ProviderCredential[]> {
  const { providers } = await daemonClient.call("agentSession.listProviders", undefined, PROVIDER_LIST_TIMEOUT_MS);
  // A custom endpoint's key is managed with the endpoint (endpointQueries), not as a provider credential.
  return providers
    .filter(({ configured, custom }) => configured && !custom)
    .map(({ provider, type }) => ({ provider, type: type === "api_key" || type === "oauth" ? type : "ambient" }));
}
