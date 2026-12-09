import type { ToolExecutionState } from "./transcript/types";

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
