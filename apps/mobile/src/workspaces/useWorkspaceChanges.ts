import { useQuery } from "@tanstack/react-query";
import type { WorkspaceRecord } from "@yishan-io/core/daemon/generated";
import {
  combineWorkspaceChanges,
  getWorkspaceTargetBranch,
  hasGit,
  type WorkspaceChangeTotals,
} from "@yishan-io/core/git";

import { useConnectionStore } from "@/state/connectionStore";
import { branchSummaryQueryOptions, changeListQueryOptions } from "@/workspaces/queries";

const NO_CHANGES: WorkspaceChangeTotals = { files: 0, additions: 0, deletions: 0 };

/** How much a workspace changed, counted as the desktop counts it. */
export function useWorkspaceChanges(nodeId: string, workspace: WorkspaceRecord): WorkspaceChangeTotals {
  const isConnected = useConnectionStore((state) => state.connectionState === "connected");
  const enabled = isConnected && hasGit(workspace);
  const targetBranch = getWorkspaceTargetBranch(workspace);
  const { data: sections } = useQuery({ ...changeListQueryOptions(nodeId, workspace.id), enabled });
  const { data: branch } = useQuery({
    ...branchSummaryQueryOptions(nodeId, workspace.id, targetBranch),
    enabled: enabled && targetBranch !== "",
  });
  return hasGit(workspace) ? combineWorkspaceChanges(sections, branch, targetBranch !== "") : NO_CHANGES;
}
