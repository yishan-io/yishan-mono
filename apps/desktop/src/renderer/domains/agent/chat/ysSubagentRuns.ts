import type { AgentSessionEvent } from "@shared/contracts/agentSession";
import type { SubagentRun as WireSubagentRun } from "@shared/contracts/generated/daemon";
import type { SubagentRun, SubagentRuns } from "./subagentRuns";
import type { ToolExecutionState } from "./transcript/types";

/**
 * The Yishan agent's subagent runs, as the daemon reports them: a parent's
 * records on load, then its subagent events. Keyed by run id.
 */
export type YsSubagentRuns = Readonly<Record<string, WireSubagentRun>>;

type SubagentEvent = Extract<AgentSessionEvent, { type: "subagent_started" | "subagent_finished" }>;

/** Folds one subagent event into the run it is about. */
export function applySubagentEvent(
  previous: WireSubagentRun | undefined,
  event: SubagentEvent,
  nowMs: number,
): WireSubagentRun {
  if (event.type === "subagent_started") {
    return {
      ...previous,
      runId: event.runId,
      childSessionId: event.childSessionId,
      role: event.role,
      prompt: event.prompt,
      background: event.background,
      ...(event.toolCallId ? { toolCallId: event.toolCallId } : {}),
      // A late start never undoes an end.
      status: previous && isFinished(previous.status) ? previous.status : event.status,
      startedAt: previous?.startedAt ?? nowMs,
    };
  }
  return {
    prompt: "",
    background: false,
    startedAt: nowMs,
    ...previous,
    runId: event.runId,
    childSessionId: event.childSessionId,
    role: event.role,
    status: event.status,
    ...(event.cause ? { cause: event.cause } : {}),
    ...(event.summary ? { summary: event.summary } : {}),
    ...(event.usage ? { usage: event.usage } : {}),
    finishedAt: nowMs,
  };
}

/**
 * The runs in the shape the transcript and the list of sub-agents at work read. They are keyed by
 * run id: a continued subagent has several runs in one child session.
 */
export function toSubagentRuns(runs: YsSubagentRuns): SubagentRuns {
  const out: Record<string, SubagentRun> = {};
  for (const run of Object.values(runs)) {
    const promptSummary = run.prompt.replace(/\s+/g, " ").trim() || run.role;
    out[run.runId] = {
      childSessionId: run.childSessionId,
      agentId: run.runId,
      agentName: run.role,
      ...(run.toolCallId ? { parentCallId: run.toolCallId } : {}),
      title: promptSummary === run.role ? run.role : `${run.role} — ${promptSummary}`,
      summary: promptSummary,
      startedAtMs: run.startedAt,
      isComplete: isFinished(run.status),
      state: toState(run.status),
    };
  }
  return out;
}

function isFinished(status: string): boolean {
  return status === "completed" || status === "failed" || status === "cancelled";
}

function toState(status: string): ToolExecutionState {
  switch (status) {
    case "queued":
      return "pending";
    case "running":
      return "running";
    case "completed":
      return "succeeded";
    case "failed":
      return "failed";
    case "cancelled":
      return "interrupted";
    default:
      return "unknown";
  }
}
