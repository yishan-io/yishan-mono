import { getErrorMessage } from "@yishan-io/core";

import { runAuthorized } from "@/auth/authActions";
import { lastNodeStorage } from "@/nodes/lastNodeStorage";
import type { UserNode } from "@/nodes/nodes";
import { nodesApi } from "@/nodes/nodesClient";
import { lastNodeQueryKey, nodesQueryKey } from "@/nodes/queryKeys";
import { queryClient } from "@/queryClient";

async function clearLastNode(nodeId: string): Promise<void> {
  try {
    if ((await lastNodeStorage.load()) !== nodeId) return;
    await lastNodeStorage.clear();
    queryClient.setQueryData(lastNodeQueryKey, null);
  } catch (error) {
    console.warn(`Forgetting the last chosen computer failed: ${getErrorMessage(error)}`);
  }
}

/** Takes an offline computer off the user's list, until its daemon connects to the relay again. */
export async function forgetOfflineNode(nodeId: string): Promise<void> {
  try {
    await runAuthorized((accessToken) => nodesApi.forgetNode(accessToken, nodeId));
    queryClient.setQueryData<UserNode[]>(nodesQueryKey, (nodes) => nodes?.filter((node) => node.nodeId !== nodeId));
    await clearLastNode(nodeId);
  } finally {
    // Also after a failure: the computer may have come online. fire-and-forget: the query reports its own errors.
    void queryClient.invalidateQueries({ queryKey: nodesQueryKey });
  }
}
