import type { ModelPickerOption } from "@renderer/ui/agent/model-picker/modelOptions";
import { getProviderName } from "../../providers/providerCatalog";

/**
 * Splits a model id such as "anthropic/claude-sonnet-4-5" or
 * "openrouter/anthropic/claude-sonnet-4-5" on its first slash. An id without
 * a slash has an empty provider.
 */
export function splitModelId(modelId: string): { provider: string; modelKey: string } {
  const trimmed = modelId.trim();
  const slashIndex = trimmed.indexOf("/");
  if (slashIndex < 0) return { provider: "", modelKey: trimmed };
  return {
    provider: trimmed.slice(0, slashIndex).trim().toLowerCase(),
    modelKey: trimmed.slice(slashIndex + 1).trim(),
  };
}

/** The daemon lists models under their full id; the provider is shown on its own, so its prefix is dropped. */
function stripProviderPrefix(modelName: string, providerId: string, providerName: string): string {
  const name = modelName.trim();
  const prefix = [providerId, providerName].find((value) => name.toLowerCase().startsWith(`${value.toLowerCase()}/`));
  return (prefix && name.slice(prefix.length + 1).trim()) || name;
}

/**
 * Presents a model in a picker. Without a provider of its own, the model id names it. A custom endpoint's model
 * carries the endpoint's name.
 */
export function toModelOption(model: {
  id: string;
  name: string;
  provider?: string;
  providerName?: string;
  custom?: boolean;
}): ModelPickerOption {
  const provider = model.provider?.trim().toLowerCase() || splitModelId(model.id).provider;
  const providerId = provider || "other";
  const providerName = model.providerName || (provider ? getProviderName(provider) : "Other");
  return {
    id: model.id,
    name: stripProviderPrefix(model.name, providerId, providerName),
    providerId,
    providerName,
    ...(model.custom ? { isCustomProvider: true } : {}),
  };
}
