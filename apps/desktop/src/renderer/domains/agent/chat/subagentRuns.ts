import { isNonBlank } from "./piPayload";
import type { ToolExecutionState } from "./transcript/types";
import type { AgentMessage } from "./types";

/** One sub-agent run, as the transcript and the list of sub-agents at work read it. */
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
  { isBusy }: { isBusy: boolean },
): RunningSubagent[] {
  const running = Object.values(runs)
    .filter((run) => !run.isComplete)
    .map(describeRun);
  const latest = messages.filter(({ role }) => role === "assistant" || role === "user").at(-1);
  if (!isBusy || latest?.role !== "assistant" || typeof latest.content === "string") return running;

  const answered = new Set(messages.map((message) => message.toolCallId));
  const startedCallIds = new Set(Object.values(runs).map((run) => run.parentCallId));
  const waiting = latest.content.flatMap((block): RunningSubagent[] => {
    if (block.type !== "toolCall" || block.name !== "Agent") return [];
    if (startedCallIds.has(block.id) || answered.has(block.id)) return [];
    const { agent, prompt } = block.arguments;
    if (!isNonBlank(agent) || !isNonBlank(prompt)) return [];

    const agentName = agent.trim();
    const promptSummary = prompt.replace(/\s+/g, " ").trim();
    const title = getTitle(agentName, promptSummary);
    return [{ rowId: block.id, agentName, title, promptSummary, state: "preparing" }];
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
