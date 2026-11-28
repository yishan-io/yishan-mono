import type { AgentChatRuntime } from "@renderer/domains/workbench";
import { useCallback, useState } from "react";
import { isAgentSessionBusy } from "../../../chat/agentChatTypes";
import type { AgentSessionState } from "../../../chat/agentChatTypes";
import { getAgentChatBackend } from "../../../commands/agentChatBackend";

type UseAgentChatProviderAddParams = {
  tabId: string;
  workspaceId: string;
  cwd: string;
  paneId?: string;
  sessionId: string | null;
  sessionState: AgentSessionState;
  /** The tab's agent; absent means pi. */
  runtime?: AgentChatRuntime;
};

/**
 * Owns the "add provider" dialog for the agent chat composer. React binding
 * only — the provider-visible polling and session restart race live in
 * `restartAgentSessionForProvider` (AgentChatCommands → AgentSessionRuntime).
 */
export function useAgentChatProviderAdd({
  tabId,
  workspaceId,
  cwd,
  paneId,
  sessionId,
  sessionState,
  runtime,
}: UseAgentChatProviderAddParams) {
  const backend = getAgentChatBackend(runtime);
  const [isOpen, setIsOpen] = useState(false);

  const handleProviderSaved = useCallback(
    async (providerId?: string) => {
      setIsOpen(false);
      if (!sessionId) {
        return;
      }
      await backend.onProviderSaved({
        tabId,
        workspaceId,
        cwd,
        paneId,
        sessionId,
        providerId,
        isBusy: isAgentSessionBusy(sessionState),
      });
    },
    [backend, cwd, paneId, sessionId, sessionState, tabId, workspaceId],
  );

  return {
    openAddProviderDialog: () => setIsOpen(true),
    providerCredentialDialogProps: {
      open: isOpen,
      mode: "add" as const,
      onClose: () => setIsOpen(false),
      onSaved: handleProviderSaved,
    },
  };
}
