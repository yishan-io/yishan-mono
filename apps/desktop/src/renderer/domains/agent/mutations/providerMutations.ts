import { modelKeys } from "@renderer/domains/model";
import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { daemonClient } from "@renderer/transport/daemon";
import { providerKeys } from "../queries/providerQueries";

/** Stores (adds or replaces) a provider's API key; `env` adds provider-scoped variables. */
export async function saveProviderApiKey(input: {
  provider: string;
  key: string;
  env?: Record<string, string>;
}): Promise<void> {
  await daemonClient.call("agentSession.saveApiKey", input);
  refreshProviders();
}

/** Deletes a provider's stored credential. */
export async function removeProvider(provider: string): Promise<void> {
  await daemonClient.call("agentSession.removeProvider", { provider });
  refreshProviders();
}

/** Re-reads the providers and the models they offer, e.g. after a sign-in stored a credential. */
export function refreshProviders(): void {
  const scope = getQueryScope();
  void rendererQueryClient.invalidateQueries({ queryKey: providerKeys.list(scope) });
  void rendererQueryClient.invalidateQueries({ queryKey: modelKeys.list(scope, "ys") });
}
