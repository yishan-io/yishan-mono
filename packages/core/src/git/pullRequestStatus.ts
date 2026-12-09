import type { WorkspacePullRequest } from "../daemon/generated";
import { isFailingCheckState, isSettledCheckState } from "./pullRequestCheckState";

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

/** What a pull request waits for. */
export function pullRequestAttention(pr: WorkspacePullRequest): PullRequestAttention {
  const status = livePrStatus(pr);
  if (status === "merged" || status === "closed") return status;
  const checks = pr.checks ?? [];
  if (checks.some((check) => isFailingCheckState(check.state))) return "checks-failed";
  if ((pr.reviewDecision ?? "").toUpperCase() === "CHANGES_REQUESTED") return "changes-requested";
  if ((pr.mergeable ?? "").toUpperCase() === "CONFLICTING") return "conflict";
  if ((pr.unresolvedReviewThreads ?? 0) > 0) return "unresolved-threads";
  if (checks.some((check) => !isSettledCheckState(check.state))) return "checks-running";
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
