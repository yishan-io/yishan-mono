import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { daemonClient } from "@renderer/transport/daemon";
import type { AgentEndpoint, AgentEndpointInput } from "@shared/contracts/generated/daemon";
import { endpointKeys } from "../queries/endpointQueries";
import { refreshProviders } from "./providerMutations";

/** Adds or replaces a custom endpoint. An empty `apiKey` keeps the stored key (or, for a new one, means none). */
export async function saveEndpoint(endpoint: AgentEndpointInput, apiKey: string): Promise<AgentEndpoint> {
  const saved = await daemonClient.call("agentSession.saveEndpoint", { endpoint, ...(apiKey ? { apiKey } : {}) });
  refreshEndpoints();
  return saved;
}

/** Deletes a custom endpoint and its stored key. */
export async function removeEndpoint(id: string): Promise<void> {
  await daemonClient.call("agentSession.removeEndpoint", { id });
  refreshEndpoints();
}

/** Re-reads the endpoints, the providers and the models they offer. */
function refreshEndpoints(): void {
  void rendererQueryClient.invalidateQueries({ queryKey: endpointKeys.list(getQueryScope()) });
  refreshProviders();
}
