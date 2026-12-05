import { daemonClient } from "@renderer/transport/daemon";
import { useEffect } from "react";
import { getAgentChatBackend } from "../../../runtime/agentChatBackend";
import { agentChatStore } from "../../../state/agentChatStore";
import { agentSessionStore } from "../../../state/agentSessionStore";

/**
 * Initializes an agent chat's session and restores its daemon connection
 * after reconnects. React binding only — the session start and recovery races
 * live in the agents' runtimes, behind the chat backend.
 */
export function useSessionLifecycle(sessionId: string): void {
  useEffect(() => {
    void getAgentChatBackend(sessionId).start(sessionId);
  }, [sessionId]);

  useEffect(() => {
    let hasObservedConnectedState = false;
    let shouldReattach = false;

    return daemonClient.subscribeConnectionStatus((status) => {
      if (status === "disconnected") {
        shouldReattach = true;
      } else if (status === "connected") {
        if (!hasObservedConnectedState) {
          hasObservedConnectedState = true;
        } else if (shouldReattach) {
          shouldReattach = false;
          const chat = agentSessionStore.getState().sessions[sessionId];
          // Pi's sub-agent views are read-only: they never own a daemon session to
          // reattach, and their transcript is re-streamed by the parent's events.
          // An ended chat has no process to reattach; the user continues it.
          if (!chat || (chat.view === "subagent" && chat.agent !== "ys") || chat.status === "ended") return;
          if (!agentChatStore.getState().sessionsByTabId[sessionId]) return;

          // fire-and-forget: the connection-status subscription cannot await recovery.
          void getAgentChatBackend(sessionId).recoverAfterReconnect(sessionId);
        }
      }
    });
  }, [sessionId]);
}
