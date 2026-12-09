import { getDaemonClient } from "@/connection/connectionActions";
import { queryClient } from "@/queryClient";
import { workspaceQueryKeys } from "@/workspaces/queryKeys";

/** Asks the daemon to read the pull request from GitHub again, then shows what it read. */
export async function refreshPullRequest(nodeId: string, workspaceId: string): Promise<void> {
  await getDaemonClient().call("workspace.refreshPullRequest", { workspaceId });
  await queryClient.invalidateQueries({ queryKey: workspaceQueryKeys.pullRequest(nodeId, workspaceId) });
}
