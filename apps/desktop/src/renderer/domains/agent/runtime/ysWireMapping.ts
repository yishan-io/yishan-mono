import { THINKING_LEVELS, requestQuestions } from "@yishan-io/core/agentChat";
import type { AgentSessionEvent, AgentSessionMessage } from "@yishan-io/core/daemon";
import type {
  AgentSessionModelInfo,
  UIAnswer,
  UIRequest,
  SessionStats as WireSessionStats,
} from "@yishan-io/core/daemon/generated";
import { normalizeIncomingAgentMessage } from "../chat/inboundMessage";
import type {
  AgentMessage,
  AgentModel,
  AgentPendingUiOption,
  AgentPendingUiRequest,
  AgentSessionStats,
  AgentStreamEvent,
} from "../chat/types";

/**
 * Pure mappings from the Yishan agent's wire types to the chat store's types.
 * The wire messages share Pi's message shape, so they go through the same
 * normaliser (and its size budgets) as Pi messages.
 */

type MessageDeltaEvent = Extract<AgentSessionEvent, { type: "message_delta" }>;

/** The desktop's answer to a pending question, as the pending-question UI reports it. */
export type PendingUiResponse = { value?: string; confirmed?: boolean; cancelled?: boolean; customText?: string };

/**
 * Maps a wire message to a chat message. Compaction summaries return null:
 * the chat shows compaction from its events, not as a transcript message.
 */
export function toAgentMessage(message: AgentSessionMessage): AgentMessage | null {
  if (message.role === "compactionSummary") {
    return null;
  }
  const raw: Record<string, unknown> = { ...message, id: message.messageId };
  if (message.role === "assistant" && message.usage) {
    const { costUsd, ...usage } = message.usage;
    raw.usage = costUsd === undefined ? usage : { ...usage, cost: { total: costUsd } };
  }
  const mapped = normalizeIncomingAgentMessage(raw);
  // The transcript entry names the message in places that outlive the chat, such as its points.
  if (mapped && message.entryId) mapped.entryId = message.entryId;
  return mapped;
}

/**
 * Maps a streaming fragment to the store's stream delta. Only block starts and
 * text or thinking fragments map: the store ignores tool-call argument
 * fragments, and message_end carries every block's final content.
 */
export function toAgentStreamEvent(delta: MessageDeltaEvent): AgentStreamEvent | null {
  const { kind, phase, contentIndex } = delta;
  if (phase === "start") {
    if (kind === "text") return { type: "text_start", contentIndex };
    if (kind === "thinking") return { type: "thinking_start", contentIndex };
    return { type: "toolcall_start", contentIndex, toolCallId: delta.toolCallId ?? "", toolName: delta.toolName ?? "" };
  }

  if (phase === "delta" && delta.delta !== undefined) {
    if (kind === "text") return { type: "text_delta", contentIndex, delta: delta.delta };
    if (kind === "thinking") return { type: "thinking_delta", contentIndex, delta: delta.delta };
  }
  return null;
}

/**
 * Maps a structured question to the pending-question UI's request. A
 * multiple choice uses the UI's multi-select input, which answers with option
 * numbers. A set keeps its questions as they came, for the question-set UI.
 */
export function toPendingUiRequest(request: UIRequest): AgentPendingUiRequest {
  const { question } = request;
  const base = {
    id: request.requestId,
    title: question.text,
    ...(question.context ? { message: question.context } : {}),
    ...(request.origin ? { originRole: request.origin.role } : {}),
    // A choice's placeholder hints at the free-form answer.
    ...(question.placeholder ? { placeholder: question.placeholder } : {}),
    ...(request.more?.length ? { questions: requestQuestions(request) } : {}),
  };

  if (question.kind === "confirm") {
    return { ...base, method: "confirm" };
  }

  if (question.kind === "text") {
    return { ...base, method: "input" };
  }
  const options: AgentPendingUiOption[] = (question.options ?? []).map((option, index) => ({
    index: index + 1,
    value: option.title,
    label: option.title,
    ...(option.description ? { description: option.description } : {}),
  }));
  return {
    ...base,
    method: question.allowMultiple ? "input" : "select",
    options,
    allowFreeform: question.allowFreeform ?? false,
    selectionMode: question.allowMultiple ? "multiple" : "single",
  };
}

/** Maps the pending-question UI's response to the wire answer. */
export function toUiAnswer(request: AgentPendingUiRequest, response: PendingUiResponse): UIAnswer {
  if (response.cancelled) {
    return { cancelled: true };
  }

  if (request.method === "confirm") {
    return { confirmed: response.confirmed === true };
  }

  if (response.customText !== undefined) {
    return { text: response.customText };
  }

  if (request.method === "select") {
    return response.value ? { selections: [response.value] } : { cancelled: true };
  }

  if (request.selectionMode === "multiple") {
    return multiSelectAnswer(request, response.value ?? "");
  }
  return { text: response.value ?? "" };
}

/** Reads a multi-select answer: comma-separated option numbers or exact titles, else free text when allowed. */
function multiSelectAnswer(request: AgentPendingUiRequest, value: string): UIAnswer {
  const options = request.options ?? [];
  const selections: string[] = [];
  for (const token of value.split(",").map((part) => part.trim())) {
    const byNumber = /^\d+$/.test(token) ? options[Number(token) - 1] : undefined;
    const match = byNumber ?? options.find((option) => option.value === token);
    if (match && !selections.includes(match.value)) {
      selections.push(match.value);
    }
  }

  if (selections.length > 0) {
    return { selections };
  }
  const text = value.trim();
  return request.allowFreeform && text ? { text } : { cancelled: true };
}

/** Maps a model to the store's model. */
export function toAgentModel(model: AgentSessionModelInfo): AgentModel {
  return {
    id: model.id,
    name: model.name || model.id,
    provider: model.provider,
    ...(model.contextWindow ? { contextWindow: model.contextWindow } : {}),
    ...(model.custom ? { custom: true, providerName: model.providerName } : {}),
    ...(model.thinkingLevels ? { thinkingLevelMap: toThinkingLevelMap(model.thinkingLevels) } : {}),
    reasoning: model.reasoning,
  };
}

/** A Claude Code model names the levels it takes; every other level is unsupported. */
function toThinkingLevelMap(levels: readonly string[]): Record<string, string | null> {
  return Object.fromEntries(THINKING_LEVELS.map((level) => [level, levels.includes(level) ? level : null]));
}

/** Maps session counts to the store's stats; context usage needs the model's window. */
export function toSessionStats(stats: WireSessionStats, contextWindow: number | undefined): AgentSessionStats {
  const { tokens } = stats;
  const out: AgentSessionStats = {
    tokens: {
      input: tokens.input,
      output: tokens.output,
      cacheRead: tokens.cacheRead,
      cacheWrite: tokens.cacheWrite,
      total: tokens.totalTokens,
    },
    cost: tokens.costUsd ?? 0,
  };

  if (stats.contextWindowUsed !== undefined && contextWindow) {
    out.contextUsage = {
      tokens: stats.contextWindowUsed,
      contextWindow,
      percent: (stats.contextWindowUsed / contextWindow) * 100,
    };
  }
  return out;
}
