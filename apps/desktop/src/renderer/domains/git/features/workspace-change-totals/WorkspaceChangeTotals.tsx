import { useWorkspace } from "@renderer/domains/workspace";
import { GitChangeTotals } from "@renderer/ui/git/GitChangeTotals";
import { useQuery } from "@tanstack/react-query";
import {
  type WorkspaceChangeTotals as ChangeTotals,
  combineWorkspaceChanges,
  getWorkspaceTargetBranch,
  hasGit,
} from "@yishan-io/core/git";
import { changeQueries } from "../../queries/changeQueries";

/** How much a workspace changed: its working tree plus its commits on top of the source branch. */
export function useChangeTotals(workspaceId: string): ChangeTotals {
  const workspace = useWorkspace(workspaceId);
  const enabled = hasGit(workspace);
  const targetBranch = getWorkspaceTargetBranch(workspace);
  const { data: sections } = useQuery({ ...changeQueries.list(workspaceId), enabled });
  const { data: branch } = useQuery({
    ...changeQueries.branchSummary(workspaceId, targetBranch),
    enabled: enabled && targetBranch !== "",
  });

  return enabled
    ? combineWorkspaceChanges(sections, branch, targetBranch !== "")
    : { files: 0, additions: 0, deletions: 0 };
}

/** The lines a workspace added and deleted, for its row in the navigator. */
export function WorkspaceChangeTotals({ workspaceId }: { workspaceId: string }) {
  const { additions, deletions } = useChangeTotals(workspaceId);
  return (
    <GitChangeTotals testId={`workspace-change-totals-${workspaceId}`} additions={additions} deletions={deletions} />
  );
}
