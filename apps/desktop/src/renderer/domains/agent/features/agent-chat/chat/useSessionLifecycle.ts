import { subscribeDaemonConnectionStatus } from "@renderer/transport/daemon/daemonEvents";
import { useEffect } from "react";
import { startAgentChatSession } from "../../../commands/agentChatCommands";
import { recoverAgentSessionAfterReconnect } from "../../../runtime/agentSessionRuntime";
import { agentChatStore } from "../../../state/agentChatStore";
import { agentSessionStore } from "../../../state/agentSessionStore";

/**
 * Initializes an agent chat's Pi session and restores its daemon connection
 * after reconnects. React binding only — the session start and recovery races
 * live in AgentSessionRuntime via the AgentChatCommands surface.
 */
export function useSessionLifecycle(sessionId: string): void {
  useEffect(() => {
    void startAgentChatSession(sessionId);
  }, [sessionId]);

  useEffect(() => {
    let hasObservedConnectedState = false;
    let shouldReattach = false;

    return subscribeDaemonConnectionStatus((status) => {
      if (status === "disconnected") {
        shouldReattach = true;
      } else if (status === "connected") {
        if (!hasObservedConnectedState) {
          hasObservedConnectedState = true;
        } else if (shouldReattach) {
          shouldReattach = false;
          const chat = agentSessionStore.getState().sessions[sessionId];
          // Sub-agent views are read-only: they never own a daemon session to
          // reattach, and their transcript is re-streamed by the parent's events.
          // An ended chat has no process to reattach; the user continues it.
          if (!chat || chat.view === "subagent" || chat.status === "ended") return;
          if (!agentChatStore.getState().sessionsByTabId[sessionId]) return;

          // fire-and-forget: the connection-status subscription cannot await recovery.
          void recoverAgentSessionAfterReconnect({
            sessionId,
            workspaceId: chat.workspaceId,
            cwd: chat.cwd,
            view: chat.view,
          });
        }
      }
    });
  }, [sessionId]);
}
