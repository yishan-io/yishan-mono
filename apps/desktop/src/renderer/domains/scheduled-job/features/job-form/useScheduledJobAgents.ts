import { useQueryScope } from "@renderer/domains/session";
import { cliToolQueries } from "@renderer/domains/settings";
import { useQuery } from "@tanstack/react-query";
import { SCHEDULED_JOB_AGENTS } from "../../schedule/scheduledJobScheduleRules";

/**
 * The agents a job can pick: Claude Code only when its CLI is installed on the daemon's machine. The job's own
 * agent stays listed, so editing a job does not change its agent silently.
 */
export function useScheduledJobAgents(current: string): readonly string[] {
  const { data } = useQuery(cliToolQueries.statuses(useQueryScope()));
  const hasClaude = data?.some((status) => status.toolId === "claude" && status.installed) ?? false;
  const offered = SCHEDULED_JOB_AGENTS.filter((agent) => agent !== "claude" || hasClaude);
  return offered.includes(current as (typeof offered)[number]) ? offered : [...offered, current];
}
