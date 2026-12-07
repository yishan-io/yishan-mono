import { daemonClient } from "@renderer/transport/daemon";
import type {
  ListTrackedPullRequestsResult,
  PullRequestHistory,
  WorkspacePullRequest,
} from "@shared/contracts/generated/daemon";
import { queryOptions } from "@tanstack/react-query";

/** One pull request the daemon recorded for a workspace (PR history), with its metadata parsed. */
export type PullRequestRecord = Omit<PullRequestHistory, "metadata" | "state"> & {
  /** The daemon stores the state as a string; the PR tracker only writes these three. */
  state: "open" | "closed" | "merged";
  metadata: Record<string, unknown> | null;
};

function toRecord(row: PullRequestHistory): PullRequestRecord {
  return {
    ...row,
    state: row.state as PullRequestRecord["state"],
    metadata: row.metadata ? (JSON.parse(row.metadata) as Record<string, unknown>) : null,
  };
}

/** The pull requests of workspaces. Workspace ids are unique, so the keys carry no scope. */
export const pullRequestQueries = {
  /**
   * The current branch's live pull request; null when there is none, which is asked again. Asking makes
   * the daemon look it up on GitHub; afterwards the daemon's events keep it up to date.
   */
  live: (workspaceId: string) =>
    queryOptions({
      queryKey: ["git-pull-request", workspaceId],
      queryFn: async () =>
        (await daemonClient.call("workspace.refreshPullRequest", { workspaceId })).pullRequest ?? null,
      networkMode: "always",
      staleTime: (query) => (query.state.data ? Number.POSITIVE_INFINITY : 0),
    }),

  /**
   * The pull requests the workspace tracks (its branch's first, then the ones agents or the user registered)
   * and why GitHub cannot be read, if so. The daemon answers from memory; its events mark this stale.
   */
  tracked: (workspaceId: string) =>
    queryOptions({
      queryKey: ["git-pull-request-tracked", workspaceId],
      queryFn: (): Promise<ListTrackedPullRequestsResult> =>
        daemonClient.call("workspace.listTrackedPullRequests", { workspaceId }),
      networkMode: "always",
      staleTime: Number.POSITIVE_INFINITY,
    }),

  /** The pull requests the daemon recorded for the workspace, newest detection first. */
  history: (workspaceId: string) =>
    queryOptions({
      queryKey: ["git-pull-request-history", workspaceId],
      queryFn: async () =>
        (await daemonClient.call("workspace.listPullRequests", { workspaceId })).pullRequests.map(toRecord),
      networkMode: "always",
      staleTime: 0,
    }),
};

/**
 * Derives one canonical display status string from one live daemon pull-request
 * object, normalising the raw `status` field and draft/complete flags.
 */
export function livePrStatus(pr: WorkspacePullRequest): string {
  const s = (pr.status ?? "").toLowerCase();
  const reviewDecision = (pr.reviewDecision ?? "").toLowerCase();
  if (pr.complete || s === "merged") return "merged";
  if (pr.isDraft || s === "draft") return "draft";
  if (s === "closed") return "closed";
  if (reviewDecision === "approved") return "approved";
  return "open";
}
