import type { TrackedPullRequest, WorkspacePullRequest } from "@shared/contracts/generated/daemon";
import { type PullRequestRecord, livePrStatus } from "./pullRequestQueries";

/** What a pull request waits for, most urgent first; the first three need the author. */
export type PullRequestAttention =
  | "checks-failed"
  | "changes-requested"
  | "conflict"
  | "unresolved-threads"
  | "checks-running"
  | "ready"
  | "in-review"
  | "draft"
  | "merged"
  | "closed";

const failingCheckStates = new Set(["FAILURE", "TIMED_OUT", "CANCELLED", "ACTION_REQUIRED", "ERROR"]);
const settledCheckStates = new Set([...failingCheckStates, "SUCCESS", "NEUTRAL", "SKIPPED", "STALE"]);

/** What a pull request waits for. */
export function pullRequestAttention(pr: WorkspacePullRequest): PullRequestAttention {
  const status = livePrStatus(pr);
  if (status === "merged" || status === "closed") return status;
  const checks = pr.checks ?? [];
  if (checks.some((check) => failingCheckStates.has(check.state.toUpperCase()))) return "checks-failed";
  if ((pr.reviewDecision ?? "").toUpperCase() === "CHANGES_REQUESTED") return "changes-requested";
  if ((pr.mergeable ?? "").toUpperCase() === "CONFLICTING") return "conflict";
  if ((pr.unresolvedReviewThreads ?? 0) > 0) return "unresolved-threads";
  if (checks.some((check) => !settledCheckStates.has(check.state.toUpperCase()))) return "checks-running";
  if (status === "draft") return "draft";
  return status === "approved" ? "ready" : "in-review";
}

/** Whether the pull request is neither merged nor closed. */
export function isOpen(pr: WorkspacePullRequest): boolean {
  const status = livePrStatus(pr);
  return status !== "merged" && status !== "closed";
}

/** Whether the pull request waits for its author: failed checks, requested changes or a conflict. */
export function needsAction(pr: WorkspacePullRequest): boolean {
  const attention = pullRequestAttention(pr);
  return attention === "checks-failed" || attention === "changes-requested" || attention === "conflict";
}

/** Whether two pull requests are the same one: the same number in the same repository. */
export function isSamePullRequest(a: WorkspacePullRequest, b: WorkspacePullRequest): boolean {
  return a.number === b.number && (a.nameWithOwner ?? "").toLowerCase() === (b.nameWithOwner ?? "").toLowerCase();
}

/** The tracked pull requests other than the branch's, which the pane shows in full above them. */
export function registeredPullRequests(
  tracked: TrackedPullRequest[],
  branch: WorkspacePullRequest | undefined,
): TrackedPullRequest[] {
  return tracked.filter((entry) => !branch || !isSamePullRequest(entry.pullRequest, branch));
}

/** The reference the daemon takes for a tracked pull request. */
export function pullRequestReference(pr: WorkspacePullRequest): string {
  return pr.url || (pr.nameWithOwner ? `${pr.nameWithOwner}#${pr.number}` : String(pr.number));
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

/** The recorded pull requests no longer tracked (ended, or left behind by a branch switch), newest first. */
export function untrackedHistory(history: PullRequestRecord[], tracked: WorkspacePullRequest[]): PullRequestRecord[] {
  return history.filter(
    (row) =>
      !tracked.some(
        (pr) =>
          String(pr.number) === row.prId &&
          (!pr.nameWithOwner || pr.nameWithOwner.toLowerCase() === row.nameWithOwner.toLowerCase()),
      ),
  );
}
