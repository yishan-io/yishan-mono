import { getSupportedThinkingLevels } from "@yishan-io/core/agentChat";
import type { AgentSessionModelInfo } from "@yishan-io/core/daemon/generated";
import type { TFunction } from "i18next";

/** A thinking level in words, as the desktop's `agentChat.thinkingLevel.levels`; an unknown level reads as is. */
export function thinkingLevelLabel(level: string, t: TFunction): string {
  return t(`agentChat.thinkingLevel.levels.${level}`, { defaultValue: level });
}

/** A model as the desktop's menu names it: "provider/name", with a custom endpoint's own name. */
export function modelLabel(model: AgentSessionModelInfo): string {
  const provider = (model.custom && model.providerName) || model.provider;
  return `${provider}/${model.name || model.id}`;
}

/** Whether two entries name the same model. */
export function isSameModel(a: AgentSessionModelInfo | null, b: AgentSessionModelInfo): boolean {
  return a !== null && a.id === b.id && a.provider.trim().toLowerCase() === b.provider.trim().toLowerCase();
}

/**
 * The thinking levels to offer for a model; none when it does not reason, so the control is hidden. A Claude Code
 * model names its own (effort) levels.
 */
export function thinkingLevelChoices(model: AgentSessionModelInfo | null): string[] {
  const levels = model?.thinkingLevels ?? getSupportedThinkingLevels(model);
  return levels.length <= 1 ? [] : levels;
}

/** The models grouped by provider, in the order the computer lists them. */
export function groupModelsByProvider(models: readonly AgentSessionModelInfo[]): [string, AgentSessionModelInfo[]][] {
  const groups = new Map<string, AgentSessionModelInfo[]>();
  for (const model of models) {
    const provider = (model.custom && model.providerName) || model.provider;
    groups.set(provider, [...(groups.get(provider) ?? []), model]);
  }
  return [...groups.entries()];
}

/**
 * The models whose provider, name or id hold every word of the query, case aside, in the computer's order. An empty
 * query keeps them all.
 */
export function filterModels(models: readonly AgentSessionModelInfo[], query: string): AgentSessionModelInfo[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...models];
  return models.filter((model) => {
    const text = `${modelLabel(model)} ${model.id} ${model.provider}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}
