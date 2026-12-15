import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useEffect } from "react";
import { getAgentChatBackend } from "../../../runtime/agentChatBackend";
import { agentChatStore } from "../../../state/agentChatStore";
import { agentSessionStore } from "../../../state/agentSessionStore";

/** Sends the chat's first prompt, once, as soon as its session has started and waits for input. */
export function useInitialPrompt(tabId: string): void {
  const initialPrompt = agentSessionStore((state) => state.sessions[tabId]?.initialPrompt);
  const sessionId = agentChatStore((state) => {
    const chat = state.sessionsByTabId[tabId];
    return chat?.hasLoadedState && chat.state === "idle" ? chat.sessionId : null;
  });

  useEffect(() => {
    if (!initialPrompt || !sessionId) return;
    // Cleared before it is sent, so a render while it is sent does not send it again.
    agentSessionStore.getState().update(tabId, { initialPrompt: undefined });
    // fire-and-forget: a failure shows as the turn's error.
    void getAgentChatBackend(tabId)
      .sendPrompt(sessionId, initialPrompt, [])
      .catch((error: unknown) => agentChatStore.getState().setTurnError(tabId, getErrorMessage(error)));
  }, [initialPrompt, sessionId, tabId]);
}
