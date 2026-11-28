import {
  listAgentSessionProviders,
  removeAgentSessionProvider,
  saveAgentSessionApiKey,
} from "../daemon/daemonAgentSessionProcedures";

/** How a configured provider gets its credential. */
export type ProviderCredentialType = "api_key" | "oauth" | "ambient";

/** One provider the Yishan agent can use. */
export type ProviderCredentialStatus = {
  provider: string;
  /** "ambient" means the credential comes from the environment, not from storage. */
  type: ProviderCredentialType;
};

/** Lists the providers that have a credential: stored ones and those found in the environment. */
export async function listProviderCredentials(): Promise<ProviderCredentialStatus[]> {
  const providers = await listAgentSessionProviders();
  return providers.flatMap((entry) => {
    if (!entry.configured) return [];
    return [{ provider: entry.provider, type: entry.type ?? "ambient" }];
  });
}

/** Stores (adds or replaces) a provider's API key; env adds provider-scoped variables. */
export async function saveProviderApiKey(provider: string, key: string, env?: Record<string, string>): Promise<void> {
  await saveAgentSessionApiKey({ provider, key, ...(env ? { env } : {}) });
}

/** Deletes a provider's stored credential. */
export async function removeProviderCredential(provider: string): Promise<void> {
  await removeAgentSessionProvider({ provider });
}
