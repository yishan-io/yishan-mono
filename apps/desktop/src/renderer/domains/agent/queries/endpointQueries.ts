import type { QueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import type {
  AgentEndpoint,
  AgentEndpointModel,
  AgentSessionDiscoverEndpointModelsParams,
} from "@shared/contracts/generated/daemon";
import { queryOptions } from "@tanstack/react-query";

/** Listing models waits on the endpoint itself; the daemon gives up after 15 seconds. */
const DISCOVER_TIMEOUT_MS = 20_000;

export const endpointKeys = {
  list: (scope: QueryScope) => [scope, "agent-endpoints"] as const,
};

export const endpointQueries = {
  /** The custom model endpoints (LiteLLM, company gateways) the Yishan agent can use. */
  list: (scope: QueryScope) =>
    queryOptions({
      queryKey: endpointKeys.list(scope),
      queryFn: fetchEndpoints,
      networkMode: "always",
    }),
};

async function fetchEndpoints(): Promise<AgentEndpoint[]> {
  const { endpoints } = await daemonClient.call("agentSession.listEndpoints", undefined);
  return endpoints;
}

/** Asks an endpoint which models it serves; this also checks its URL and key. */
export async function fetchEndpointModels(
  params: AgentSessionDiscoverEndpointModelsParams,
): Promise<AgentEndpointModel[]> {
  const { models } = await daemonClient.call("agentSession.discoverEndpointModels", params, DISCOVER_TIMEOUT_MS);
  return models;
}
