import {
  MAX_PER_TAB_AGGREGATE_UTF8_BYTES,
  MAX_SUBAGENT_AGGREGATE_UTF8_BYTES,
  MAX_SUBAGENT_CHILDREN,
  MAX_SUBAGENT_MESSAGES_PER_CHILD,
  countMessageUtf8Bytes,
} from "./budget";
import type { AgentMessage } from "./types";

/** Maximum messages retained per chat tab transcript. */
export const MAX_MESSAGES_PER_TAB = 1000;

/**
 * Keeps the newest messages that fit the count and byte limits, and at least the last one. Older
 * messages loaded on purpose are kept from `keepFromId` on.
 */
export function trimSessionMessages(messages: AgentMessage[], keepFromId?: string | null): AgentMessage[] {
  let start = Math.max(0, messages.length - MAX_MESSAGES_PER_TAB);
  let bytes = 0;
  for (let index = messages.length - 1; index >= start; index--) {
    const message = messages[index];
    if (message) bytes += countMessageUtf8Bytes(message);
    if (bytes > MAX_PER_TAB_AGGREGATE_UTF8_BYTES && index < messages.length - 1) start = index + 1;
  }
  const keepFrom = keepFromId ? messages.findIndex((message) => message.id === keepFromId) : -1;
  return cutMessages(messages, keepFrom >= 0 ? Math.min(start, keepFrom) : start);
}

/** Removes the messages before `start`, and the results that lost their calls with them. */
export function cutMessages(messages: AgentMessage[], start: number): AgentMessage[] {
  if (start <= 0) return messages;

  const cutCallIds = new Set(
    messages.slice(0, start).flatMap(({ role, content }) => {
      if (role !== "assistant" || typeof content === "string") return [];
      return content.flatMap((block) => (block.type === "toolCall" ? [block.id] : []));
    }),
  );
  return messages
    .slice(start)
    .filter(({ role, toolCallId }) => role !== "toolResult" || !toolCallId || !cutCallIds.has(toolCallId));
}

/**
 * Keeps the newest messages of each child, and the last children in the order of their ids that
 * fit the byte limit, at least one.
 */
export function trimSubagentLiveTranscripts(
  transcripts: Record<string, AgentMessage[]>,
): Record<string, AgentMessage[]> {
  const kept: [string, AgentMessage[]][] = [];
  let bytes = 0;
  for (const childId of Object.keys(transcripts).sort().slice(-MAX_SUBAGENT_CHILDREN).reverse()) {
    const all = transcripts[childId] ?? [];
    const messages = cutMessages(all, all.length - MAX_SUBAGENT_MESSAGES_PER_CHILD);
    bytes += messages.reduce((sum, message) => sum + countMessageUtf8Bytes(message), 0);
    if (bytes > MAX_SUBAGENT_AGGREGATE_UTF8_BYTES && kept.length > 0) break;
    kept.unshift([childId, messages]);
  }
  return Object.fromEntries(kept);
}
