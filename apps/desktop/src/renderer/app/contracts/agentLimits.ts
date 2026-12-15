/** Links to the agent limits page of settings, for the Domains that point there. */

/** The settings link param that opens a project's limits, such as `/settings?tab=agentLimits&project=<id>`. */
export const AGENT_LIMITS_PROJECT_PARAM = "project";

/** The link that opens the agent limits, of one project when it names one. */
export function agentLimitsPath(projectId?: string | null): string {
  const params = new URLSearchParams({ tab: "agentLimits" });
  if (projectId) params.set(AGENT_LIMITS_PROJECT_PARAM, projectId);
  return `/settings?${params}`;
}
