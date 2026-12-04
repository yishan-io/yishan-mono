import { parseSubagentLifecycleMessage } from "../agentChatSubagents";
import type { AgentMessage } from "../agentChatTypes";
import type { ToolExecutionState } from "./types";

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
