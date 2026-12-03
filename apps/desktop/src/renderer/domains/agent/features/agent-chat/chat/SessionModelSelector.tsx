import { updatePreference, useDisplayPreference } from "@renderer/domains/preferences";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { type AgentModel, isAgentSessionBusy } from "../../../chat/agentChatTypes";
import { restartAgentSessionForProvider } from "../../../commands/agentChatCommands";
import { chatPreference } from "../../../queries/chatPreference";
import { fetchAgentModels } from "../../../runtime/agentSessionRuntime";
import { agentChatStore } from "../../../state/agentChatStore";
import { setAgentModel, setAgentThinkingLevel } from "../../../subscriptions/agentChatPiEventShared";
import { ProviderCredentialDialog } from "../../provider-credentials/ProviderCredentialDialog";
import { AgentModelSelector } from "../../select-model/AgentModelSelector";

const NO_MODELS: AgentModel[] = [];

type Props = {
  tabId: string;
  workspaceId: string;
  cwd: string;
};

/** Picks the model and thinking level of one chat session, and adds providers. */
export function SessionModelSelector({ tabId, workspaceId, cwd }: Props) {
  const [isAddingProvider, setIsAddingProvider] = useState(false);
  const { defaultModel } = useDisplayPreference(chatPreference);
  const { sessionId, sessionState, models, currentModel, thinkingLevel } = agentChatStore(
    useShallow((state) => {
      const session = state.sessionsByTabId[tabId];
      return {
        sessionId: session?.sessionId ?? null,
        sessionState: session?.state ?? "starting",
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
  const handleProviderSaved = async (providerId?: string) => {
    setIsAddingProvider(false);
    if (!sessionId) return;
    // The credential is saved; a busy session is left running and the
    // provider applies to new sessions.
    if (!providerId || isAgentSessionBusy(sessionState)) {
      await fetchAgentModels({ tabId, sessionId });
      return;
    }
    await restartAgentSessionForProvider({ tabId, workspaceId, cwd, sessionId, providerId });
  };

  return (
    <>
      {models.length > 0 ? (
        <AgentModelSelector
          models={models}
          currentModel={currentModel}
          thinkingLevel={thinkingLevel}
          onModelChange={(model) => {
            if (sessionId)
              void run(setAgentModel({ tabId, sessionId, provider: model.provider ?? "", modelId: model.id }));
          }}
          onThinkingLevelSelect={(level) => {
            if (sessionId) void run(setAgentThinkingLevel({ tabId, sessionId, level }));
          }}
          onAddProvider={() => setIsAddingProvider(true)}
          defaultModel={defaultModel}
          onSetDefaultModel={(model) => void updatePreference(chatPreference, { defaultModel: model })}
        />
      ) : null}
      <ProviderCredentialDialog
        open={isAddingProvider}
        mode="add"
        onClose={() => setIsAddingProvider(false)}
        onSaved={handleProviderSaved}
      />
    </>
  );
}
