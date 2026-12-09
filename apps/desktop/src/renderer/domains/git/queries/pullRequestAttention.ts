import type { WorkspacePullRequest } from "@yishan-io/core/daemon/generated";
import type { PullRequestAttention } from "@yishan-io/core/git";
import type { PullRequestRecord } from "./pullRequestQueries";

/** Whether two pull requests are the same one: the same number in the same repository. */
export function isSamePullRequest(a: WorkspacePullRequest, b: WorkspacePullRequest): boolean {
  return a.number === b.number && (a.nameWithOwner ?? "").toLowerCase() === (b.nameWithOwner ?? "").toLowerCase();
}

/** A change in what a pull request waits for that is worth telling the user about. */
export type PullRequestNews =
  | "checks-failed"
  | "changes-requested"
  | "conflict"
  | "checks-passed"
  | "ready"
  | "merged"
  | "closed";

/**
 * What changed between two readings of a pull request, if it is news: it now waits for its author, its checks
 * passed, it was approved, or it ended. The first reading (no `before`) is not news.
 */
export function pullRequestNews(
  before: PullRequestAttention | undefined,
  after: PullRequestAttention,
): PullRequestNews | null {
  if (!before || before === after) return null;
  switch (after) {
    case "checks-failed":
    case "changes-requested":
    case "conflict":
    case "ready":
    case "merged":
    case "closed":
      return after;
    case "in-review":
    case "unresolved-threads":
    case "draft":
      return before === "checks-running" ? "checks-passed" : null;
    default:
      return null;
  }
}

/** The recorded pull requests other than the workspace's current one, newest first. */
export function pastPullRequests(
  history: PullRequestRecord[],
  current: WorkspacePullRequest | undefined,
): PullRequestRecord[] {
  if (!current) return history;
  return history.filter(
    (row) =>
      String(current.number) !== row.prId ||
      (Boolean(current.nameWithOwner) && current.nameWithOwner?.toLowerCase() !== row.nameWithOwner.toLowerCase()),
  );
}
