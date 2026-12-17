import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useState } from "react";
import { useShallow } from "zustand/react/shallow";
import type { AgentModel } from "../../../chat/types";
import { type DefaultModel, setDefaultModel, useDefaultModel } from "../../../queries/defaultModelQueries";
import { getAgentChatBackend } from "../../../runtime/agentChatBackend";
import { agentChatStore } from "../../../state/agentChatStore";
import { agentSessionStore } from "../../../state/agentSessionStore";
import { ProviderCredentialDialog } from "../../providers/ProviderCredentialDialog";
import { AgentModelSelector } from "../../select-model/AgentModelSelector";

const NO_MODELS: AgentModel[] = [];

/**
 * Picks the model and thinking level of one chat session, and adds providers. A Claude Code chat picks among
 * Claude's own models and effort levels: it has no Yishan providers or default model.
 */
export function SessionModelSelector({ tabId }: { tabId: string }) {
  const [isAddingProvider, setIsAddingProvider] = useState(false);
  const defaultModel = useDefaultModel();
  const isClaude = agentSessionStore((state) => state.sessions[tabId]?.agent === "claude");
  const { sessionId, models, currentModel, thinkingLevel } = agentChatStore(
    useShallow((state) => {
      const session = state.sessionsByTabId[tabId];
      return {
        sessionId: session?.sessionId ?? null,
        models: session?.availableModels ?? NO_MODELS,
        currentModel: session?.currentModel ?? null,
        thinkingLevel: session?.thinkingLevel ?? "medium",
      };
    }),
  );

  const run = async (operation: Promise<unknown>) => {
    try {
      await operation;
    } catch (error) {
      agentChatStore.getState().setTurnError(tabId, getErrorMessage(error));
    }
  };
  const handleProviderSaved = () => {
    setIsAddingProvider(false);
    if (sessionId) void run(getAgentChatBackend(tabId).onProviderSaved(sessionId));
  };

  return (
    <>
      {models.length > 0 ? (
        <AgentModelSelector
          compact
          models={models}
          currentModel={currentModel}
          thinkingLevel={thinkingLevel}
          onModelChange={(model) => {
            if (sessionId) void run(getAgentChatBackend(tabId).setModel(sessionId, model.provider ?? "", model.id));
          }}
          onThinkingLevelSelect={(level) => {
            if (sessionId) void run(getAgentChatBackend(tabId).setThinkingLevel(sessionId, level));
          }}
          {...(isClaude
            ? {}
            : {
                onAddProvider: () => setIsAddingProvider(true),
                defaultModel,
                onSetDefaultModel: (model: DefaultModel) => void setDefaultModel(model),
              })}
        />
      ) : null}
      {isAddingProvider ? (
        <ProviderCredentialDialog mode="add" onClose={() => setIsAddingProvider(false)} onSaved={handleProviderSaved} />
      ) : null}
    </>
  );
}
