import { queryOptions } from "@tanstack/react-query";
import { isForbiddenError } from "@yishan-io/core/daemon";

import { getDaemonClient } from "@/connection/connectionActions";
import { daemonQueryKey } from "@/connection/queryKeys";

const MAX_RETRIES = 3;

/** The skills a ys chat in the folder loads. */
export function sessionSkillsQueryOptions(nodeId: string, cwd: string) {
  return queryOptions({
    queryKey: [...daemonQueryKey(nodeId), "session-skills", cwd] as const,
    queryFn: async () => (await getDaemonClient().call("agentSession.listSkills", { cwd })).skills,
    retry: (failures, error) => !isForbiddenError(error) && failures < MAX_RETRIES,
  });
}

/** The ys agent's subagent roles, offered as mentions. */
export function subagentRolesQueryOptions(nodeId: string) {
  return queryOptions({
    queryKey: [...daemonQueryKey(nodeId), "subagent-roles"] as const,
    queryFn: async () => (await getDaemonClient().call("agentSession.listRoles")).roles,
    retry: (failures, error) => !isForbiddenError(error) && failures < MAX_RETRIES,
  });
}
