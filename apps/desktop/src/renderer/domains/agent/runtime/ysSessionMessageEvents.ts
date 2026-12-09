import type { AgentSessionEvent, AgentSessionMessage } from "@yishan-io/core/daemon";
import { truncateMessageContent } from "../chat/inboundMessage";
import { applyStreamDelta, cloneAgentMessage } from "../chat/streamMessages";
import type { AgentMessage } from "../chat/types";
import { agentChatStore } from "../state/agentChatStore";
import {
  flushAgentChatStreamBuffer,
  peekAgentChatStreamMessage,
  queueAgentChatStreamMessage,
} from "./agentChatStreamBuffer";
import { toAgentMessage, toAgentStreamEvent } from "./ysWireMapping";

type EventOf<T extends AgentSessionEvent["type"]> = Extract<AgentSessionEvent, { type: T }>;

/**
 * Message events of a Yishan agent session, applied to the chat store.
 *
 * Ids: an assistant message streams under its live messageId. A message that
 * is only committed (user, tool result, custom, or an assistant whose start
 * this tab missed) is stored under its entryId, the id history pages use, so
 * a message seen both in a reloaded page and as a live event is kept once.
 */

function latestStreamingMessage(tabId: string): AgentMessage | null {
  return (
    peekAgentChatStreamMessage(tabId) ?? agentChatStore.getState().sessionsByTabId[tabId]?.streamingMessage ?? null
  );
}

function setTurnErrorFrom(tabId: string, message: AgentMessage): void {
  const turnError = message.errorMessage?.trim();
  if (turnError) {
    agentChatStore.getState().setTurnError(tabId, turnError);
  } else {
    agentChatStore.getState().clearTurnError(tabId);
  }
}

function committedId(wire: AgentSessionMessage): string {
  return wire.entryId || wire.messageId;
}

function hasMessage(tabId: string, id: string): boolean {
  return (
    agentChatStore
      .getState()
      .sessionsByTabId[tabId]?.messages.some((message) => message.id === id || message.entryId === id) ?? false
  );
}

/** Starts streaming an assistant message; other roles wait for message_end. */
export function applyMessageStart(tabId: string, event: EventOf<"message_start">): void {
  const message = toAgentMessage(event.message);
  if (message?.role !== "assistant") return;
  setTurnErrorFrom(tabId, message);
  flushAgentChatStreamBuffer(tabId);
  const store = agentChatStore.getState();
  store.updateStreamingMessage(tabId, {
    ...cloneAgentMessage(message),
    id: event.message.messageId,
    startedAtMs: Date.now(),
  });

  if (store.sessionsByTabId[tabId]?.isTurnActive) {
    store.setActiveCoreTurnAssistantId(tabId, event.message.messageId);
  }
}

/** Appends one fragment to the streaming message it belongs to. */
export function applyMessageDelta(tabId: string, event: EventOf<"message_delta">): void {
  const delta = toAgentStreamEvent(event);
  const base = latestStreamingMessage(tabId);
  if (!delta || base?.id !== event.messageId) return;
  const next = cloneAgentMessage(base);
  applyStreamDelta(next, delta);
  truncateMessageContent(next);
  queueAgentChatStreamMessage({
    tabId,
    message: next,
    onFlush: (message) => agentChatStore.getState().updateStreamingMessage(tabId, message),
  });
}

/** Commits a message; for a streamed assistant message its final content replaces the deltas. */
export function applyMessageEnd(tabId: string, event: EventOf<"message_end">): void {
  const message = toAgentMessage(event.message);
  if (!message) return;
  flushAgentChatStreamBuffer(tabId);
  const store = agentChatStore.getState();
  if (message.role === "assistant") {
    setTurnErrorFrom(tabId, message);
    const base = latestStreamingMessage(tabId);
    if (base?.id === event.message.messageId && typeof base.startedAtMs === "number") {
      store.updateStreamingMessage(tabId, {
        ...cloneAgentMessage(message),
        id: base.id,
        ...(event.message.entryId ? { entryId: event.message.entryId } : {}),
        startedAtMs: base.startedAtMs,
        durationMs: Math.max(0, Date.now() - base.startedAtMs),
      });
      store.finalizeStreamingMessage(tabId);
      return;
    }
    store.setActiveCoreTurnAssistantId(tabId, null);
  }
  const id = committedId(event.message);
  if (!hasMessage(tabId, id)) {
    store.appendMessage(tabId, { ...cloneAgentMessage(message), id });
  }
}
