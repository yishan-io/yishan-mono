import type { AgentSessionEventEnvelope, AgentSessionMessage } from "@yishan-io/core/daemon";
import type {
  AgentSessionModelInfo,
  SessionCommand,
  SessionSnapshot,
  SessionSubagent,
  UIRequest,
} from "@yishan-io/core/daemon/generated";

/** A ys conversation as the phone shows it, kept up to date from session events. */
export type Transcript = {
  messages: AgentSessionMessage[];
  /** The last event applied; events up to it are skipped when they arrive again. */
  lastSeq: number;
  isStreaming: boolean;
  /** A question or approval that waits for the user. */
  pendingRequest: UIRequest | null;
  hasEnded: boolean;
  /** Older messages exist before the first one. */
  hasMore: boolean;
  /** The session's model and thinking level; either app can change them. */
  model: AgentSessionModelInfo | null;
  thinkingLevel: string;
  isClaude: boolean;
  /** The models a Claude Code chat can switch to; null when the computer lists them (ys), or cannot say. */
  sessionModels: AgentSessionModelInfo[] | null;
  /** The session's folder. */
  cwd: string;
  /** The slash commands and subagents a Claude Code chat offers; empty for ys. */
  commands: SessionCommand[];
  subagents: SessionSubagent[];
};

type AssistantContent = Extract<AgentSessionMessage, { role: "assistant" }>["content"];

/** A transcript from the session's snapshot and its newest messages. */
export function createTranscript(
  snapshot: SessionSnapshot,
  messages: AgentSessionMessage[],
  hasMore: boolean,
): Transcript {
  return {
    messages,
    lastSeq: snapshot.seq,
    isStreaming: snapshot.isStreaming,
    pendingRequest: snapshot.pendingUiRequest ?? null,
    hasEnded: false,
    hasMore,
    model: snapshot.model ?? null,
    thinkingLevel: snapshot.thinkingLevel,
    isClaude: snapshot.agent === "claude",
    sessionModels: snapshot.models ?? null,
    cwd: snapshot.cwd,
    commands: snapshot.commands ?? [],
    subagents: snapshot.subagents ?? [],
  };
}

/**
 * Whether two messages are the same one. A live message carries a random
 * messageId and gets its entryId when it is committed; a stored message uses
 * its entryId as messageId. So one message read from a page and seen as an
 * event matches on the entry id.
 */
function isSameMessage(a: AgentSessionMessage, b: AgentSessionMessage): boolean {
  if (a.messageId === b.messageId) return true;
  const entryA = a.entryId || "";
  const entryB = b.entryId || "";
  return (entryA !== "" && (entryA === entryB || entryA === b.messageId)) || (entryB !== "" && entryB === a.messageId);
}

/** Adds older messages before the ones shown. */
export function prependMessages(transcript: Transcript, older: AgentSessionMessage[], hasMore: boolean): Transcript {
  const fresh = older.filter((message) => !transcript.messages.some((shown) => isSameMessage(shown, message)));
  return { ...transcript, messages: [...fresh, ...transcript.messages], hasMore };
}

/** Applies one session event; events already applied are skipped. */
export function applySessionEvent(transcript: Transcript, envelope: AgentSessionEventEnvelope): Transcript {
  if (envelope.seq <= transcript.lastSeq) return transcript;
  const next = { ...transcript, lastSeq: envelope.seq };
  const { event } = envelope;
  switch (event.type) {
    case "message_start":
    case "message_end":
      return { ...next, messages: upsertMessage(next.messages, event.message) };
    case "message_delta":
      return { ...next, messages: applyDelta(next.messages, event) };
    case "agent_start":
      return { ...next, isStreaming: true };
    case "agent_end":
    case "agent_settled":
      return { ...next, isStreaming: false };
    case "ui_request":
      return { ...next, pendingRequest: event.request };
    case "ui_request_end":
      // Answered here, on the desktop or by a timeout: it is gone everywhere.
      return next.pendingRequest?.requestId === event.requestId ? { ...next, pendingRequest: null } : next;
    case "model_changed":
      return { ...next, model: event.model };
    case "thinking_level_changed":
      return { ...next, thinkingLevel: event.level };
    case "session_end":
      return { ...next, isStreaming: false, pendingRequest: null, hasEnded: true };
    default:
      return next;
  }
}

/**
 * Adds a message or replaces the one it is. A committed message can match
 * both its live copy and its stored copy: it replaces the first and the other
 * is dropped.
 */
function upsertMessage(messages: AgentSessionMessage[], message: AgentSessionMessage): AgentSessionMessage[] {
  const index = messages.findIndex((existing) => isSameMessage(existing, message));
  if (index < 0) return [...messages, message];
  return messages.flatMap((existing, at) => {
    if (at === index) return [message];
    return at > index && isSameMessage(existing, message) ? [] : [existing];
  });
}

type DeltaEvent = Extract<AgentSessionEventEnvelope["event"], { type: "message_delta" }>;

/** Streams text and thinking into the message; a tool call shows once it starts, its arguments at message_end. */
function applyDelta(messages: AgentSessionMessage[], delta: DeltaEvent): AgentSessionMessage[] {
  const index = messages.findIndex((message) => message.messageId === delta.messageId);
  const message = messages[index];
  // A stored message (entryId set) is whole: a delta that arrives after reading it is already in it.
  if (!message || message.role !== "assistant" || message.entryId) return messages;
  const content: AssistantContent = message.content.slice();
  const block = content[delta.contentIndex];
  if (delta.kind === "toolCall") {
    if (delta.phase !== "start" || block) return messages;
    content[delta.contentIndex] = {
      type: "toolCall",
      id: delta.toolCallId ?? "",
      name: delta.toolName ?? "",
      arguments: {},
    };
  } else {
    if (!delta.delta) return messages;
    if (delta.kind === "text") {
      content[delta.contentIndex] = { type: "text", text: (block?.type === "text" ? block.text : "") + delta.delta };
    } else {
      const previous = block?.type === "thinking" ? block.thinking : "";
      content[delta.contentIndex] = { type: "thinking", thinking: previous + delta.delta };
    }
  }
  const copy = messages.slice();
  copy[index] = { ...message, content };
  return copy;
}
