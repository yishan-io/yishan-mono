import { useQueryScope } from "@renderer/domains/session";
import { cliToolQueries } from "@renderer/domains/settings";
import { useQuery } from "@tanstack/react-query";

/** The agents a task run can use: the Yishan agent, or Claude Code in a terminal of the new workspace. */
export type TaskRunAgent = "ys" | "claude";

/** The task-run agents available here: Claude Code only when its CLI is installed on the daemon's machine. */
export function useTaskRunAgents(): TaskRunAgent[] {
  const { data } = useQuery(cliToolQueries.statuses(useQueryScope()));
  const hasClaude = data?.some((status) => status.toolId === "claude" && status.installed) ?? false;
  return hasClaude ? ["ys", "claude"] : ["ys"];
}
