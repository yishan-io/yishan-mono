import type { AgentMessage } from "./agentChatTypes";

/**
 * Merges a history response into the messages the chat already has. History decides what the
 * chat contains and in which order; the renderer only adds the timing it observed. Live messages after the last one both sides know are
 * kept, because the response was taken before them. An earlier one that history lacks was
 * compacted away. Sub-agent lifecycle messages never appear in history and are always kept; they
 * go first, so that trimming drops them before the conversation.
 */
export function mergeHistory(
  history: AgentMessage[],
  current: AgentMessage[],
  unconfirmedIds: Readonly<Record<string, true>>,
): AgentMessage[] {
  const currentById = new Map(current.map((message) => [message.id, message]));
  // A Map keeps one message per id, in the order of its first appearance.
  const merged = new Map(history.map((message) => [message.id, withTiming(message, currentById.get(message.id))]));

  const lastSharedIndex = current.reduce((last, message, index) => (merged.has(message.id) ? index : last), -1);
  const tail = current.filter(
    (message, index) =>
      index > lastSharedIndex && unconfirmedIds[message.id] && !merged.has(message.id) && !isLifecycle(message),
  );
  const lifecycles = current.filter((message) => isLifecycle(message) && !merged.has(message.id));

  return [...lifecycles, ...merged.values(), ...tail];
}

function withTiming(message: AgentMessage, observed: AgentMessage | undefined): AgentMessage {
  if (observed?.startedAtMs === undefined) return message;
  return { ...message, startedAtMs: observed.startedAtMs, durationMs: observed.durationMs };
}

function isLifecycle(message: AgentMessage): boolean {
  return message.role === "custom" && message.customType === "pi-subagent-child";
}
