import type { AgentMessage } from "./types";

/**
 * Merges a history response into the messages the chat already has. History decides what the
 * chat contains and in which order; the renderer only adds the timing it observed. Live messages after the last one both sides know are
 * kept, because the response was taken before them. An earlier one that history lacks was
 * compacted away.
 */
export function mergeHistory(
  history: AgentMessage[],
  current: AgentMessage[],
  unconfirmedIds: Readonly<Record<string, true>>,
): AgentMessage[] {
  // A streamed message is kept under its live id; the history names it by its entry id.
  const currentById = new Map(current.flatMap((message) => keysOf(message).map((key) => [key, message] as const)));
  // A Map keeps one message per id, in the order of its first appearance.
  const merged = new Map(history.map((message) => [message.id, withTiming(message, currentById.get(message.id))]));
  const isShared = (message: AgentMessage) => keysOf(message).some((key) => merged.has(key));

  const lastSharedIndex = current.reduce((last, message, index) => (isShared(message) ? index : last), -1);
  const tail = current.filter(
    (message, index) => index > lastSharedIndex && unconfirmedIds[message.id] && !isShared(message),
  );

  return [...merged.values(), ...tail];
}

function keysOf(message: AgentMessage): string[] {
  return message.entryId ? [message.id, message.entryId] : [message.id];
}

function withTiming(message: AgentMessage, observed: AgentMessage | undefined): AgentMessage {
  if (observed?.startedAtMs === undefined) return message;
  return { ...message, startedAtMs: observed.startedAtMs, durationMs: observed.durationMs };
}
