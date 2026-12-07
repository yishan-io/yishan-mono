import type { GitPullRequestCheck, WorkspacePullRequest } from "@shared/contracts/generated/daemon";
import { livePrStatus } from "../../queries/pullRequestQueries";

/** What the pane shows of the branch's pull request. */
export type PullRequestTabDerivedState = {
  liveStatus: string;
  checks: GitPullRequestCheck[];
  deployments: NonNullable<WorkspacePullRequest["deployments"]>;
  prNumber: number;
  prTitle: string | undefined;
  prUrl: string | undefined;
  prBranch: string | undefined;
  prBaseBranch: string | undefined;
  mergeEnabled: boolean;
  prOpen: boolean;
};

const failingCheckStates = new Set(["FAILURE", "TIMED_OUT", "CANCELLED", "ACTION_REQUIRED"]);

/** Returns whether a pull request check should block merge actions. */
export function isFailingCheck(check: GitPullRequestCheck): boolean {
  return failingCheckStates.has(check.state.toUpperCase());
}

/** Returns whether a live pull request can be merged from the current view. */
export function canMergePullRequest(pr: WorkspacePullRequest): boolean {
  if (livePrStatus(pr) !== "open") {
    return false;
  }

  const checks = pr.checks ?? [];
  if (checks.length === 0) {
    return true;
  }

  return !checks.some(isFailingCheck);
}

/** Derives what the pane shows of the branch's pull request. */
export function derivePullRequestTabState(pullRequest: WorkspacePullRequest): PullRequestTabDerivedState {
  const liveStatus = livePrStatus(pullRequest);
  return {
    liveStatus,
    checks: pullRequest.checks ?? [],
    deployments: pullRequest.deployments ?? [],
    prNumber: pullRequest.number,
    prTitle: pullRequest.title,
    prUrl: pullRequest.url,
    prBranch: pullRequest.branch,
    prBaseBranch: pullRequest.baseBranch,
    mergeEnabled: canMergePullRequest(pullRequest),
    prOpen: !pullRequest.complete && liveStatus !== "closed",
  };
}
