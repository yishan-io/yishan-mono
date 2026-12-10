import { useQuery } from "@tanstack/react-query";
import type { WorkspaceRecord } from "@yishan-io/core/daemon/generated";
import { hasGit } from "@yishan-io/core/git";

import { branchListQueryOptions } from "@/newWorkspace/queries";
import { useConnectionStore } from "@/state/connectionStore";

/**
 * The workspace's branch. The project's own checkout records none, so git is asked which one is checked out;
 * empty for a folder or until git answers.
 */
export function useWorkspaceBranch(nodeId: string, workspace: WorkspaceRecord): string {
  const isConnected = useConnectionStore((state) => state.connectionState === "connected");
  const recorded = workspace.branch?.trim() ?? "";
  const branches = useQuery({
    ...branchListQueryOptions(nodeId, workspace.id),
    enabled: isConnected && hasGit(workspace) && !recorded,
  });
  return recorded || branches.data?.currentBranch || "";
}
