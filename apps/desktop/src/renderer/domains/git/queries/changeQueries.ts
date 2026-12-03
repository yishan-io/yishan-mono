import { daemonClient } from "@renderer/transport/daemon";
import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { isWorkspaceNotFoundError } from "@shared/errors/getErrorMessage";
import { queryOptions } from "@tanstack/react-query";
import { processGitChangeSections } from "../changeSections";

/** True when git can be asked about the workspace: a checkout that is there, not a plain folder. */
export function hasGit(workspace: WorkspaceRecord | undefined): workspace is WorkspaceRecord {
  return Boolean(
    workspace?.localPath && workspace.kind !== "folder" && (!workspace.state || workspace.state === "active"),
  );
}

/** A branch as the remote has it; "" stays "". */
export function toRemoteBranch(branch: string): string {
  return !branch || branch.includes("/") ? branch : `origin/${branch}`;
}

/**
 * The changes of workspaces; git events mark them outdated. Workspace ids are
 * unique, so the keys carry no scope.
 */
export const changeQueries = {
  /** Every change query of one workspace. */
  key: (workspaceId: string) => ["git-changes", workspaceId] as const,

  /** The working tree's changes. Git may be busy (index.lock) while an agent works, so a failure is tried again. */
  list: (workspaceId: string) =>
    queryOptions({
      queryKey: [...changeQueries.key(workspaceId), "list"],
      queryFn: async () => processGitChangeSections(await daemonClient.call("git.listChanges", { workspaceId })),
      networkMode: "always",
      staleTime: 5_000,
      retry: (failureCount, error) => failureCount < 3 && !isWorkspaceNotFoundError(error),
      retryDelay: 5_000,
    }),

  /** The commits the branch has on top of `targetBranch`. */
  commits: (workspaceId: string, targetBranch: string) =>
    queryOptions({
      queryKey: [...changeQueries.key(workspaceId), "commits", targetBranch],
      queryFn: () => daemonClient.call("git.commitsToTarget", { workspaceId, targetBranch }),
      networkMode: "always",
      staleTime: 5_000,
    }),

  /** How much the branch's commits change compared to `targetBranch`. */
  branchSummary: (workspaceId: string, targetBranch: string) =>
    queryOptions({
      queryKey: [...changeQueries.key(workspaceId), "branch-summary", targetBranch],
      queryFn: () => daemonClient.call("git.branchDiffSummary", { workspaceId, targetBranch }),
      networkMode: "always",
      staleTime: 5_000,
    }),
};
