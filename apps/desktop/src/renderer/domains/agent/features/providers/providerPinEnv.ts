import { getProvider } from "@renderer/domains/model";

const AWS_PROFILE_PREFIX = "AWS_PROFILE: ";

/**
 * The env values that pin an ambient credential, derived from its source (e.g.
 * "AWS_PROFILE: ai-bedrock"). Null when the source cannot be pinned.
 */
export function getProviderPinEnv(providerId: string, source: string | undefined): Record<string, string> | null {
  if (!getProvider(providerId)?.envVars?.length || !source?.startsWith(AWS_PROFILE_PREFIX)) return null;
  const profile = source.slice(AWS_PROFILE_PREFIX.length).trim();
  return profile ? { AWS_PROFILE: profile } : null;
}
