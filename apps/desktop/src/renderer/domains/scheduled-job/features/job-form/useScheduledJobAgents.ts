import { useClaudeCodeInstalled } from "@renderer/domains/model";
import { SCHEDULED_JOB_AGENTS } from "../../schedule/scheduledJobScheduleRules";

/**
 * The agents a job can pick: Claude Code only when its CLI is installed on the daemon's machine. The job's own
 * agent stays listed, so editing a job does not change its agent silently.
 */
export function useScheduledJobAgents(current: string): readonly string[] {
  const hasClaude = useClaudeCodeInstalled();
  const offered = SCHEDULED_JOB_AGENTS.filter((agent) => agent !== "claude" || hasClaude);
  return offered.includes(current as (typeof offered)[number]) ? offered : [...offered, current];
}
