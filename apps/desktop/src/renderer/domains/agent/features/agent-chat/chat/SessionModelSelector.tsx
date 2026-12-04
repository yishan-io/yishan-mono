import { updatePreference, useDisplayPreference } from "@renderer/domains/preferences";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useState } from "react";
import { useShallow } from "zustand/react/shallow";
import type { AgentModel } from "../../../chat/types";
import { chatPreference } from "../../../queries/chatPreference";
import { getAgentChatBackend } from "../../../runtime/agentChatBackend";
import { agentChatStore } from "../../../state/agentChatStore";
import { ProviderCredentialDialog } from "../../providers/ProviderCredentialDialog";
import { AgentModelSelector } from "../../select-model/AgentModelSelector";

const NO_MODELS: AgentModel[] = [];

/** Picks the model and thinking level of one chat session, and adds providers. */
export function SessionModelSelector({ tabId }: { tabId: string }) {
  const [isAddingProvider, setIsAddingProvider] = useState(false);
  const { defaultModel } = useDisplayPreference(chatPreference);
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
          models={models}
          currentModel={currentModel}
          thinkingLevel={thinkingLevel}
          onModelChange={(model) => {
            if (sessionId) void run(getAgentChatBackend(tabId).setModel(sessionId, model.provider ?? "", model.id));
          }}
          onThinkingLevelSelect={(level) => {
            if (sessionId) void run(getAgentChatBackend(tabId).setThinkingLevel(sessionId, level));
          }}
          onAddProvider={() => setIsAddingProvider(true)}
          defaultModel={defaultModel}
          onSetDefaultModel={(model) => void updatePreference(chatPreference, { defaultModel: model })}
        />
      ) : null}
      {isAddingProvider ? (
        <ProviderCredentialDialog mode="add" onClose={() => setIsAddingProvider(false)} onSaved={handleProviderSaved} />
      ) : null}
    </>
  );
}
