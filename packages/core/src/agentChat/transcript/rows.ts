import { getMessageText } from "../messageText";
import type { AgentMessage } from "../messageTypes";
import { isNonBlank } from "../payload";
import { projectSubagentCompletion } from "../subagentCompletion";
import type { SubagentRun, SubagentRuns } from "../subagentRun";
import { buildTurn, type ToolFacts } from "./turn";
import type { BackgroundCommandState, ToolExecutionState, TranscriptRow } from "./types";

export type TranscriptInput = {
  messages: readonly AgentMessage[];
  /** The one of `messages` that is still growing. */
  streamingMessage?: AgentMessage | null;
  /** Whether the last turn is still in progress, also between its messages. */
  isWorking?: boolean;
  /** What tool execution events reported, by call id. */
  executions?: Readonly<Record<string, ToolExecutionState>>;
  subagentRuns?: SubagentRuns;
  /** Shell commands that went to the background, by the call that started them. */
  backgroundCommands?: Readonly<Record<string, BackgroundCommandState>>;
  /** The rows built before; those with nothing new are used again. */
  previousRows?: readonly TranscriptRow[];
};

/** What each row was built from. */
const sourcesByRow = new WeakMap<TranscriptRow, readonly unknown[]>();

/** A turn before it is laid out. */
type Turn = {
  kind: "turn";
  messages: AgentMessage[];
  /** The assistant messages since the last user message; a turn cut by another row goes on after it. */
  timed: AgentMessage[];
  askedAtMs: number | undefined;
  isContinued: boolean;
};

type Entry = Turn | { kind: "user" | "toolResult" | "completion"; message: AgentMessage };

/**
 * Turns the messages of a chat into the rows its transcript shows. Most calls follow a change to
 * the last message only, so a row keeps its identity until something it was built from changes.
 */
export function buildTranscriptRows(input: TranscriptInput): TranscriptRow[] {
  const { messages, streamingMessage = null } = input;
  const facts = collectToolFacts(messages, input);
  const entries = splitEntries(messages);
  const last = entries.filter((entry) => entry.kind === "turn" || entry.kind === "user").at(-1);
  const previousById = new Map(input.previousRows?.map((row) => [row.id, row]));
  const reuse = (id: string, sources: readonly unknown[], build: () => TranscriptRow): TranscriptRow => {
    const previous = previousById.get(id);
    if (previous && isSame(sourcesByRow.get(previous), sources)) return previous;
    const row = build();
    sourcesByRow.set(row, sources);
    return row;
  };

  return entries.map((entry) => {
    if (entry.kind !== "turn") return reuse(entry.message.id, [entry.message], () => buildMessageRow(entry));

    const isStreaming = streamingMessage !== null && entry.messages.includes(streamingMessage);
    const isWorking = !entry.isContinued && (isStreaming || (input.isWorking === true && entry === last));
    const startedAtMs = isWorking ? getStartedAt(entry) : undefined;
    const workedDurationMs = isWorking || entry.isContinued ? null : getWorkedDuration(entry);
    const { messages: turnMessages } = entry;
    const toolFacts = turnMessages
      .flatMap(getCallIds)
      .flatMap((id) => [
        facts.resultsByCallId.get(id),
        facts.executions[id],
        facts.backgroundCommands[id],
        ...(facts.runsByCallId.get(id) ?? []),
      ]);
    return reuse(
      turnMessages[0]?.id ?? "",
      [isWorking, startedAtMs, workedDurationMs, isStreaming, ...turnMessages, ...toolFacts],
      () => buildTurn({ messages: turnMessages, streamingMessage, isWorking, startedAtMs, workedDurationMs }, facts),
    );
  });
}

function isSame(left: readonly unknown[] | undefined, right: readonly unknown[]): boolean {
  return left?.length === right.length && left.every((value, index) => value === right[index]);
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
  return {
    resultsByCallId,
    runsByCallId,
    executions: input.executions ?? {},
    backgroundCommands: input.backgroundCommands ?? {},
  };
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
      entries.push({ kind: "user", message });
      timed = [];
      askedAtMs = message.timestamp;
      lastTurn = undefined;
    } else if (message.role === "toolResult") {
      if (!message.toolCallId || !callIds.has(message.toolCallId)) entries.push({ kind: "toolResult", message });
    } else if (projectSubagentCompletion(message)) {
      entries.push({ kind: "completion", message });
    }
  }

  return entries;
}

function buildMessageRow({ kind, message }: Exclude<Entry, Turn>): TranscriptRow {
  const { id, timestamp, toolName, isError } = message;
  const text = getMessageText(message.content);
  const completion = kind === "completion" ? projectSubagentCompletion(message) : null;
  if (completion) return { kind: "completion", id, completion };
  if (kind === "user") return { kind, id, text, timestampMs: timestamp };
  return {
    kind: "toolResult",
    id,
    toolName: isNonBlank(toolName) ? toolName : "tool",
    text,
    isError: isError === true,
  };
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
