import { splitModelId, toModelOption, useModels } from "@renderer/domains/model";
import { useMemo } from "react";
import type { AgentModel } from "../../chat/types";

/** Every model the daemon lists, shaped as chat models; outside a chat, where no session lists them. */
export function useListedAgentModels(): AgentModel[] {
  const { models } = useModels();
  return useMemo<AgentModel[]>(
    () =>
      models.map((entry) => ({
        id: entry.id,
        name: toModelOption(entry).name,
        provider: splitModelId(entry.id).provider || undefined,
        ...(entry.custom ? { custom: true, providerName: entry.providerName } : {}),
        reasoning: entry.reasoning,
        thinkingLevelMap: entry.thinkingLevelMap,
        thinkingLevelLabels: entry.thinkingLevelLabels,
      })),
    [models],
  );
}
