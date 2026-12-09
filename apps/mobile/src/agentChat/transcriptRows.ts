import {
  type AgentContentBlock,
  type AgentMessage,
  type TranscriptRow,
  buildTranscriptRows,
  isRecord,
} from "@yishan-io/core/agentChat";
import type { AgentSessionMessage } from "@yishan-io/core/daemon";

import type { Transcript } from "@/agentChat/transcript";

/** What an image block reads as in the transcript, which shows text only. */
const IMAGE_PLACEHOLDER = "[image]";

/** Each wire message's chat message, so an unchanged message keeps its identity and its row is reused. */
const converted = new WeakMap<AgentSessionMessage, AgentMessage | null>();

type WireBlock = AgentSessionMessage extends infer M ? (M extends { content: (infer B)[] } ? B : never) : never;

function toBlock(block: WireBlock): AgentContentBlock {
  switch (block.type) {
    case "text":
      return { type: "text", text: block.text };
    case "image":
      return { type: "text", text: IMAGE_PLACEHOLDER };
    case "thinking":
      return { type: "thinking", thinking: block.redacted ? "" : block.thinking };
    case "toolCall":
      return {
        type: "toolCall",
        id: block.id,
        name: block.name,
        arguments: isRecord(block.arguments) ? block.arguments : {},
      };
  }
}

/**
 * A ys wire message as the shared transcript grouping reads it; a compaction summary has no row (the desktop shows
 * compaction from its events). An assistant message starts at its timestamp, so a turn's worked time spans its
 * answers.
 */
export function toAgentMessage(message: AgentSessionMessage): AgentMessage | null {
  if (message.role === "compactionSummary") return null;
  const base = { id: message.messageId, content: message.content.map(toBlock), timestamp: message.timestamp };
  switch (message.role) {
    case "user":
      return { ...base, role: "user" };
    case "assistant":
      return {
        ...base,
        role: "assistant",
        startedAtMs: message.timestamp,
        durationMs: message.durationMs,
        stopReason: message.stopReason,
        errorMessage: message.errorMessage,
      };
    case "toolResult":
      return {
        ...base,
        role: "toolResult",
        toolCallId: message.toolCallId,
        toolName: message.toolName,
        isError: message.isError,
        details: isRecord(message.details) ? message.details : undefined,
      };
    case "custom":
      return {
        ...base,
        role: "custom",
        customType: message.customType,
        display: message.display,
        details: isRecord(message.details) ? message.details : undefined,
      };
  }
}

function toAgentMessageCached(message: AgentSessionMessage): AgentMessage | null {
  const cached = converted.get(message);
  if (cached !== undefined) return cached;
  const result = toAgentMessage(message);
  converted.set(message, result);
  return result;
}

/** The assistant message still streaming: the last one, not yet stored, while the agent works. */
function findStreamingMessage(transcript: Transcript, messages: AgentMessage[]): AgentMessage | null {
  if (!transcript.isStreaming) return null;
  const lastWire = transcript.messages.at(-1);
  const last = messages.at(-1);
  return lastWire?.role === "assistant" && !lastWire.entryId && last?.id === lastWire.messageId ? last : null;
}

/**
 * The transcript's rows, grouped as the desktop groups them: user messages, and assistant turns with their thinking,
 * tool-call groups and closing summary. Rows that nothing changed are the previous ones, so the list keeps them.
 */
export function buildRows(transcript: Transcript, previousRows?: readonly TranscriptRow[]): TranscriptRow[] {
  const messages = transcript.messages.flatMap((message) => toAgentMessageCached(message) ?? []);
  return buildTranscriptRows({
    messages,
    streamingMessage: findStreamingMessage(transcript, messages),
    isWorking: transcript.isStreaming,
    previousRows,
  });
}

/** The error that ended the last answer, shown under the transcript; none once the user writes again. */
export function lastTurnError(transcript: Transcript): string | null {
  for (let index = transcript.messages.length - 1; index >= 0; index--) {
    const message = transcript.messages[index];
    if (message?.role === "user") return null;
    if (message?.role === "assistant") return message.stopReason === "error" ? message.errorMessage || null : null;
  }
  return null;
}
