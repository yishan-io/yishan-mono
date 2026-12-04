import { projectSubagentCompletion } from "../agentChatCompletion";
import type { AgentMessage } from "../agentChatTypes";
import { getMessageText } from "../messageText";
import { isNonBlank } from "../piPayload";
import type { SubagentRun, SubagentRuns } from "../subagentRuns";
import { type ToolFacts, buildTurn } from "./turn";
import type { ToolExecutionState, TranscriptRow } from "./types";

export type TranscriptInput = {
  messages: readonly AgentMessage[];
  /** The one of `messages` that is still growing. */
  streamingMessage?: AgentMessage | null;
  /** Whether the last turn is still in progress, also between its messages. */
  isWorking?: boolean;
  /** What tool execution events reported, by call id. */
  executions?: Readonly<Record<string, ToolExecutionState>>;
  subagentRuns?: SubagentRuns;
};

/** A turn before it is laid out. */
type Turn = {
  kind: "turn";
  messages: AgentMessage[];
  /** The assistant messages since the last user message; a turn cut by another row goes on after it. */
  timed: AgentMessage[];
  askedAtMs: number | undefined;
  isContinued: boolean;
};

type Entry = Turn | Exclude<TranscriptRow, { kind: "turn" }>;

/** Turns the messages of a chat into the rows its transcript shows. */
export function buildTranscriptRows(input: TranscriptInput): TranscriptRow[] {
  const { messages, streamingMessage = null } = input;
  const facts = collectToolFacts(messages, input);
  const entries = splitEntries(messages);
  const last = entries.filter((entry) => entry.kind === "turn" || entry.kind === "user").at(-1);
  return entries.map((entry) => {
    if (entry.kind !== "turn") return entry;

    const isStreaming = streamingMessage !== null && entry.messages.includes(streamingMessage);
    const isWorking = !entry.isContinued && (isStreaming || (input.isWorking === true && entry === last));
    return buildTurn(
      {
        messages: entry.messages,
        streamingMessage,
        isWorking,
        startedAtMs: isWorking ? getStartedAt(entry) : undefined,
        workedDurationMs: isWorking || entry.isContinued ? null : getWorkedDuration(entry),
      },
      facts,
    );
  });
}

function collectToolFacts(messages: readonly AgentMessage[], input: TranscriptInput): ToolFacts {
  const resultsByCallId = new Map<string, AgentMessage>();
  for (const message of messages) {
    if (message.role === "toolResult" && message.toolCallId) resultsByCallId.set(message.toolCallId, message);
  }
  const runsByCallId = new Map<string, SubagentRun[]>();
  for (const run of Object.values(input.subagentRuns ?? {})) {
    if (run.parentCallId) runsByCallId.set(run.parentCallId, [...(runsByCallId.get(run.parentCallId) ?? []), run]);
  }
  return { resultsByCallId, runsByCallId, executions: input.executions ?? {} };
}

function splitEntries(messages: readonly AgentMessage[]): Entry[] {
  const callIds = new Set(messages.flatMap(getCallIds));
  const entries: Entry[] = [];
  let timed: AgentMessage[] = [];
  let askedAtMs: number | undefined;
  let lastTurn: Turn | undefined;
  for (const message of messages) {
    if (message.role === "assistant") {
      if (isBareError(message)) continue;
      const previous = entries.at(-1);
      if (previous?.kind === "turn") previous.messages.push(message);
      else {
        if (lastTurn) lastTurn.isContinued = true;
        lastTurn = { kind: "turn", messages: [message], timed, askedAtMs, isContinued: false };
        entries.push(lastTurn);
      }
      timed.push(message);
    } else if (message.role === "user") {
      const { id, content, timestamp } = message;
      entries.push({ kind: "user", id, text: getMessageText(content), timestampMs: timestamp });
      timed = [];
      askedAtMs = timestamp;
      lastTurn = undefined;
    } else if (message.role === "toolResult") {
      if (message.toolCallId && callIds.has(message.toolCallId)) continue;
      entries.push({
        kind: "toolResult",
        id: message.id,
        toolName: isNonBlank(message.toolName) ? message.toolName : "tool",
        text: getMessageText(message.content),
        isError: message.isError === true,
      });
    } else {
      const completion = projectSubagentCompletion(message);
      if (completion) entries.push({ kind: "completion", id: message.id, completion });
    }
  }

  return entries;
}

function getCallIds({ role, content }: AgentMessage): string[] {
  if (role !== "assistant" || typeof content === "string") return [];
  return content.flatMap((block) => (block.type === "toolCall" ? [block.id] : []));
}

/** An answer that failed before it said anything; its error is shown elsewhere. */
function isBareError(message: AgentMessage): boolean {
  if (message.stopReason !== "error" || !message.errorMessage?.trim()) return false;
  if (typeof message.content === "string") return !message.content.trim();
  return message.content.every((block) => {
    if (block.type === "toolCall") return false;
    return !(block.type === "text" ? block.text : block.thinking).trim();
  });
}

function getStartedAt({ timed, askedAtMs }: Turn): number | undefined {
  return timed.find((message) => message.startedAtMs !== undefined)?.startedAtMs ?? askedAtMs;
}

function getWorkedDuration({ timed, askedAtMs }: Turn): number | null {
  const first = timed.find((message) => message.startedAtMs !== undefined);
  const last = timed.at(-1);
  if (first?.startedAtMs !== undefined && last?.startedAtMs !== undefined && last.durationMs !== undefined)
    return Math.max(0, last.startedAtMs + last.durationMs - first.startedAtMs);

  const durations = timed.flatMap(({ durationMs }) => (durationMs === undefined ? [] : [durationMs]));
  if (durations.length > 0) return durations.reduce((sum, duration) => sum + duration, 0);

  const endedAtMs = timed.flatMap(({ timestamp }) => timestamp ?? []).at(-1);
  return askedAtMs === undefined || endedAtMs === undefined ? null : Math.max(0, endedAtMs - askedAtMs);
}

/** The context size the latest answer reported. */
export function getContextTokens(messages: readonly AgentMessage[]): number | undefined {
  for (let index = messages.length - 1; index >= 0; index--) {
    const usage = messages[index]?.usage;
    if (usage) return usage.totalTokens ?? usage.total;
  }
  return undefined;
}
