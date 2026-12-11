import { useClaudeCodeInstalled } from "@renderer/domains/model";
import { AUTOMATION_AGENTS } from "../../schedule/scheduleRules";

/**
 * The agents an automation can pick: Claude Code only when its CLI is installed on the daemon's machine. Its own
 * agent stays listed, so editing it does not change its agent silently.
 */
export function useAutomationAgents(current: string): readonly string[] {
  const hasClaude = useClaudeCodeInstalled();
  const offered = AUTOMATION_AGENTS.filter((agent) => agent !== "claude" || hasClaude);
  return offered.includes(current as (typeof offered)[number]) ? offered : [...offered, current];
}
