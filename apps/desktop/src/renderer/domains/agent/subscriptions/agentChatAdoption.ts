/**
 * Shows ys chats started elsewhere, such as on the phone: when a chat the renderer does not show
 * starts a run, the chats the daemon holds open are read again and the new one appears as a tab.
 */
import { type SubscribeDaemonEvent, subscribeDaemonEvent } from "@renderer/transport/daemon/events";
import { restoreAgentChatSessionsFromDaemon } from "../runtime/agentChatRestore";
import { agentSessionStore } from "../state/agentSessionStore";
import { getStatusSessionId } from "../state/agentStatus";

/** Starts adopting chats; `subscribe` is the daemon event source (tests pass a fake). */
export function startAgentChatAdoption(subscribe: SubscribeDaemonEvent = subscribeDaemonEvent): () => void {
  return subscribe("notification.event", ({ agent, observerStatus }) => {
    if (agent !== "ys" || observerStatus?.normalizedEventType !== "start") return;
    const sessionId = getStatusSessionId(observerStatus.sessionKey.trim());
    if (!sessionId || agentSessionStore.getState().sessions[sessionId]) return;
    void restoreAgentChatSessionsFromDaemon();
  });
}
