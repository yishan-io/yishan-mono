import { daemonClient } from "@renderer/transport/daemon";
import type { AgentSessionMessage } from "@yishan-io/core/daemon";
import type { AgentMessage } from "../chat/types";
import { agentChatStore } from "../state/agentChatStore";
import { toAgentMessage } from "./ysWireMapping";

const PAGE_SIZE = 500;

/** How far back a message is looked for: 10 pages of the daemon's largest size. */
const MAX_PAGES = 10;

/** Whether the chat has the message, by its id or its transcript entry. */
export function hasMessage(sessionId: string, messageId: string): boolean {
  const messages = agentChatStore.getState().sessionsByTabId[sessionId]?.messages ?? [];
  return messages.some((message) => matches(message, messageId));
}

/**
 * Loads the history before the chat's oldest message until it holds `messageId`, and adds it to the
 * chat. False when the message is not found that far back.
 */
export async function loadMessagesUntil(sessionId: string, messageId: string): Promise<boolean> {
  if (hasMessage(sessionId, messageId)) return true;
  let beforeEntryId = agentChatStore.getState().sessionsByTabId[sessionId]?.messages.find((m) => m.entryId)?.entryId;
  let older: AgentMessage[] = [];
  for (let page = 0; page < MAX_PAGES && beforeEntryId; page++) {
    const result = await daemonClient.call("agentSession.getMessages", {
      sessionId,
      beforeEntryId,
      limit: PAGE_SIZE,
    });
    const messages = (result.messages as AgentSessionMessage[]).flatMap((wire) => {
      const mapped = toAgentMessage(wire);
      return mapped ? [mapped] : [];
    });
    older = [...messages, ...older];
    if (messages.some((message) => matches(message, messageId))) {
      agentChatStore.getState().prependOlderMessages(sessionId, older);
      return true;
    }
    beforeEntryId = (result.messages as AgentSessionMessage[])[0]?.entryId;
    if (!result.hasMore) break;
  }
  return false;
}

function matches(message: AgentMessage, messageId: string): boolean {
  return message.id === messageId || message.entryId === messageId;
}
