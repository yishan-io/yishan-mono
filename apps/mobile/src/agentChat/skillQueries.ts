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
