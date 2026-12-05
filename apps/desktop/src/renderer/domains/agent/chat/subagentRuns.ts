import { isNonBlank } from "./piPayload";
import { parseSubagentLifecycleMessage } from "./subagentLifecycle";
import type { ToolExecutionState } from "./transcript/types";
import type { AgentMessage } from "./types";

/** One sub-agent session, as its parent's messages describe it. */
export type SubagentRun = {
  readonly childSessionId: string;
  readonly agentId?: string;
  readonly agentName?: string;
  /** The `Agent` call that started it; none when a slash command did. */
  readonly parentCallId?: string;
  readonly title?: string;
  readonly summary?: string;
  readonly startedAtMs?: number;
  readonly isComplete: boolean;
  readonly state: ToolExecutionState;
};

export type SubagentRuns = Readonly<Record<string, SubagentRun>>;

/**
 * Collects the sub-agents of a session by child session id. A sub-agent that started before the
 * session ended and never reported its completion was interrupted.
 */
export function collectSubagentRuns(messages: readonly AgentMessage[], sessionEndedAtMs: number | null): SubagentRuns {
  const runs = new Map<string, SubagentRun>();
  for (const message of messages) {
    const run = message.role === "toolResult" ? readResult(message) : readLifecycle(message);
    if (!run) continue;

    const previous = runs.get(run.childSessionId);
    if (previous?.isComplete && !run.isComplete) continue;
    runs.set(run.childSessionId, { ...previous, ...run });
  }

  if (sessionEndedAtMs !== null) {
    for (const [id, run] of runs) {
      if (!run.isComplete && (run.startedAtMs ?? 0) < sessionEndedAtMs)
        runs.set(id, { ...run, isComplete: true, state: "interrupted" });
    }
  }

  return Object.fromEntries(runs);
}

function readLifecycle(message: AgentMessage): SubagentRun | null {
  const lifecycle = parseSubagentLifecycleMessage(message);
  if (!lifecycle) return null;

  const { agentId, agentName, childSessionId, parentToolCallId, title, summary } = lifecycle;
  const createdAt = message.details?.createdAt;
  const createdAtMs = typeof createdAt === "string" ? Date.parse(createdAt) : Number.NaN;
  const isComplete = lifecycle.event === "completed";
  return {
    childSessionId,
    agentId,
    agentName,
    parentCallId: parentToolCallId,
    title,
    summary,
    startedAtMs: Number.isFinite(createdAtMs) ? createdAtMs : (message.startedAtMs ?? message.timestamp),
    isComplete,
    state: isComplete ? getOutcome(lifecycle.status) : "running",
  };
}

/** A foreground `Agent` call returns once its sub-agent has finished. */
function readResult({ toolCallId, details }: AgentMessage): SubagentRun | null {
  if (!toolCallId || details?.mode !== "foreground") return null;
  if (typeof details.sessionId !== "string" || !details.sessionId.trim()) return null;

  return {
    childSessionId: details.sessionId,
    ...(typeof details.agentId === "string" ? { agentId: details.agentId } : {}),
    parentCallId: toolCallId,
    isComplete: true,
    state: getOutcome(details.status),
  };
}

function getOutcome(status: unknown): ToolExecutionState {
  if (status === "completed") return "succeeded";
  if (status === "failed") return "failed";
  return status === "cancelled" ? "interrupted" : "unknown";
}

/** One row of the list of sub-agents at work. */
export type RunningSubagent = {
  /** The child session id, or the call id until the session is known. */
  rowId: string;
  agentName: string;
  agentId?: string;
  childSessionId?: string;
  title: string;
  promptSummary: string;
  state: "queued" | "preparing" | "running";
};

/**
 * Lists the sub-agents that run and the `Agent` calls whose sub-agent has not started yet. A call
 * without a result is only still at work in a busy session, before any later answer or user message.
 */
export function listRunningSubagents(
  messages: readonly AgentMessage[],
  runs: SubagentRuns,
  { isBusy, endedAtMs }: { isBusy: boolean; endedAtMs: number | null },
): RunningSubagent[] {
  const latest = messages.filter(({ role }) => role === "assistant" || role === "user").at(-1);
  const results = new Map(messages.map((message) => [message.toolCallId, message]));
  const startedCallIds = new Set(Object.values(runs).map((run) => run.parentCallId));
  const running = Object.values(runs)
    .filter((run) => !run.isComplete)
    .map(describeRun);
  const waiting = messages.flatMap((message) => {
    if (message.role !== "assistant" || typeof message.content === "string") return [];
    if (endedAtMs !== null && (message.timestamp ?? message.startedAtMs ?? 0) < endedAtMs) return [];

    return message.content.flatMap((block): RunningSubagent[] => {
      if (block.type !== "toolCall" || block.name !== "Agent" || startedCallIds.has(block.id)) return [];
      const { agent, prompt } = block.arguments;
      if (!isNonBlank(agent) || !isNonBlank(prompt)) return [];

      const result = results.get(block.id);
      const isAccepted = result?.details?.mode === "background" && !result.isError;
      if (!isAccepted && (result || !isBusy || message !== latest)) return [];

      const agentName = agent.trim();
      const promptSummary = prompt.replace(/\s+/g, " ").trim();
      const title = getTitle(agentName, promptSummary);
      return [{ rowId: block.id, agentName, title, promptSummary, state: isAccepted ? "queued" : "preparing" }];
    });
  });
  return [...running, ...waiting];
}

function describeRun({
  childSessionId,
  agentId,
  agentName = "agent",
  title,
  summary,
  state,
}: SubagentRun): RunningSubagent {
  const promptSummary = summary ?? (title && getSummary(title, agentName)) ?? agentName;
  return {
    rowId: childSessionId,
    agentId,
    agentName,
    childSessionId,
    title: title ?? getTitle(agentName, promptSummary),
    promptSummary,
    state: state === "pending" ? "queued" : "running",
  };
}

function getTitle(agentName: string, promptSummary: string): string {
  return promptSummary === agentName ? agentName : `${agentName} — ${promptSummary}`;
}

function getSummary(title: string, agentName: string): string {
  const prefix = `${agentName} — `;
  return title.startsWith(prefix) ? title.slice(prefix.length).trim() || agentName : title;
}
