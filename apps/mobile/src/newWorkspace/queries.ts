import { queryOptions } from "@tanstack/react-query";

import { getDaemonClient } from "@/connection/connectionActions";
import { workspaceQueryKeys } from "@/workspaces/queryKeys";

/** The branches of a project's own checkout, to start a new workspace from. */
export function branchListQueryOptions(nodeId: string, workspaceId: string) {
  return queryOptions({
    queryKey: [...workspaceQueryKeys.changes(nodeId, workspaceId), "branches"],
    queryFn: () => getDaemonClient().call("git.branches", { workspaceId }),
  });
}
