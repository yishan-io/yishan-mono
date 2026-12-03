import { useWorkspace } from "@renderer/domains/workspace";
import { useQuery } from "@tanstack/react-query";
import { countUniqueChangedPaths, sumGitChangeLines } from "../changeSections";
import { changeQueries, hasGit, toRemoteBranch } from "../queries/changeQueries";

/** How much a workspace changed: its working tree plus its commits on top of the source branch. */
export function useChangeTotals(workspaceId: string): { files: number; additions: number; deletions: number } {
  const workspace = useWorkspace(workspaceId);
  const enabled = hasGit(workspace);
  const targetBranch = toRemoteBranch(workspace?.sourceBranch?.trim() ?? "");
  const { data: sections } = useQuery({ ...changeQueries.list(workspaceId), enabled });
  const { data: branch } = useQuery({
    ...changeQueries.branchSummary(workspaceId, targetBranch),
    enabled: enabled && targetBranch !== "",
  });

  // Without both, the numbers would jump once the other arrives.
  if (!enabled || !sections || (targetBranch && !branch)) return { files: 0, additions: 0, deletions: 0 };

  const lines = sumGitChangeLines(sections);
  return {
    files: countUniqueChangedPaths(branch?.files ?? [], sections),
    additions: lines.additions + (branch?.additions ?? 0),
    deletions: lines.deletions + (branch?.deletions ?? 0),
  };
}
