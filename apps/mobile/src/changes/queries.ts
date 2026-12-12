import { queryOptions } from "@tanstack/react-query";
import { isForbiddenError, isNotFoundError } from "@yishan-io/core/daemon";
import { type DiffSource, readFileDiff } from "@yishan-io/core/git";

import { CommitDiffUnavailableError } from "@/changes/errors";
import { getDaemonClient } from "@/connection/connectionActions";
import { workspaceQueryKeys } from "@/workspaces/queryKeys";

/** The branch's commits on top of the target branch and the files they changed. */
export function commitsQueryOptions(nodeId: string, workspaceId: string, targetBranch: string) {
  return queryOptions({
    queryKey: [...workspaceQueryKeys.changes(nodeId, workspaceId), "commits", targetBranch],
    queryFn: () => getDaemonClient().call("git.commitsToTarget", { workspaceId, targetBranch }),
    retry: 2,
  });
}

/** Whether the branch has an upstream and how many commits it has not pushed. */
export function branchStatusQueryOptions(nodeId: string, workspaceId: string) {
  return queryOptions({
    queryKey: [...workspaceQueryKeys.changes(nodeId, workspaceId), "branch-status"],
    queryFn: () => getDaemonClient().call("git.branchStatus", { workspaceId }),
    retry: 2,
  });
}

/** Both sides of one file's diff; git events mark it outdated with the workspace's other changes. */
export function fileDiffQueryOptions(nodeId: string, workspaceId: string, path: string, source: DiffSource) {
  return queryOptions({
    queryKey: [...workspaceQueryKeys.changes(nodeId, workspaceId), "diff", JSON.stringify(source), path],
    queryFn: async () => {
      try {
        return await readFileDiff(getDaemonClient(), { workspaceId, path, source });
      } catch (error) {
        if (source.kind === "commit" && isForbiddenError(error)) throw new CommitDiffUnavailableError();
        throw error;
      }
    },
    // Trying again helps neither an old daemon nor a commit that is gone.
    retry: (failureCount, error) =>
      !(error instanceof CommitDiffUnavailableError) && !isNotFoundError(error) && failureCount < 2,
  });
}

/** The workspace's pull request with its checks, as the daemon last read it from GitHub. */
export function pullRequestQueryOptions(nodeId: string, workspaceId: string) {
  return queryOptions({
    queryKey: workspaceQueryKeys.pullRequest(nodeId, workspaceId),
    queryFn: () => getDaemonClient().call("workspace.getPullRequest", { workspaceId }),
  });
}
