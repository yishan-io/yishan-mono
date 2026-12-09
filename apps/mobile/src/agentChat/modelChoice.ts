import { getSupportedThinkingLevels } from "@yishan-io/core/agentChat";
import type { AgentSessionModelInfo } from "@yishan-io/core/daemon/generated";

/** Thinking levels in words, as the desktop's `agentChat.thinkingLevel.levels`; an unknown level reads as is. */
const THINKING_LEVEL_LABELS: Record<string, string> = {
  off: "Off",
  minimal: "Minimal",
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Extra high",
  max: "Max",
};

/** A thinking level in words. */
export function thinkingLevelLabel(level: string): string {
  return THINKING_LEVEL_LABELS[level] ?? level;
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

/** The thinking levels to offer for a model; none when it does not reason, so the control is hidden. */
export function thinkingLevelChoices(model: AgentSessionModelInfo | null): string[] {
  const levels = getSupportedThinkingLevels(model);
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
