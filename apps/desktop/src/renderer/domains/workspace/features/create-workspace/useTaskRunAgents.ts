import { useClaudeCodeInstalled } from "@renderer/domains/model";

/** The agents a task run can use: the Yishan agent, or Claude Code (a chat, or a terminal as the user set it). */
export type TaskRunAgent = "ys" | "claude";

/** The task-run agents available here: Claude Code only when its CLI is installed on the daemon's machine. */
export function useTaskRunAgents(): TaskRunAgent[] {
  return useClaudeCodeInstalled() ? ["ys", "claude"] : ["ys"];
}
