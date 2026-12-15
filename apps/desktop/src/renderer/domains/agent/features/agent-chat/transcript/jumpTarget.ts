import type { TranscriptRow } from "@yishan-io/core/agentChat";
import type { AgentMessage } from "../../../chat/types";

/**
 * The row that shows a message, by its id or transcript entry: a row is named after its first
 * message, so it is the last row that starts at or before the message. -1 when the chat lacks it.
 */
export function rowIndexOfMessage(
  rows: readonly TranscriptRow[],
  messages: readonly AgentMessage[],
  messageId: string,
): number {
  const target = messages.findIndex((message) => message.id === messageId || message.entryId === messageId);
  if (target < 0) return -1;
  const indexById = new Map(messages.map((message, index) => [message.id, index]));
  let best = -1;
  let bestStart = -1;
  rows.forEach((row, index) => {
    const start = indexById.get(row.id);
    if (start !== undefined && start <= target && start > bestStart) {
      best = index;
      bestStart = start;
    }
  });
  return best;
}
