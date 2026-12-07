import { rendererQueryClient } from "@renderer/query/queryClient";
import { daemonClient } from "@renderer/transport/daemon";
import type { WorkspacePullRequest } from "@shared/contracts/generated/daemon";
import { pullRequestQueries } from "../queries/pullRequestQueries";

export type MergeMethod = "merge" | "squash" | "rebase";

type PullRequestInput = { workspaceId: string; pullRequest: WorkspacePullRequest };

/** Shows how the pull request ended before the daemon reports it. */
function showResult(workspaceId: string, pullRequest: WorkspacePullRequest): void {
  rendererQueryClient.setQueryData(pullRequestQueries.live(workspaceId).queryKey, pullRequest);
  void rendererQueryClient.invalidateQueries({ queryKey: pullRequestQueries.history(workspaceId).queryKey });
}

export async function mergePullRequest({
  workspaceId,
  pullRequest,
  ...options
}: PullRequestInput & { method: MergeMethod; deleteBranch: boolean }): Promise<void> {
  await daemonClient.call("git.prMerge", { workspaceId, prNumber: pullRequest.number, ...options });
  showResult(workspaceId, { ...pullRequest, complete: true, status: "merged" });
}

export async function closePullRequest({ workspaceId, pullRequest }: PullRequestInput): Promise<void> {
  await daemonClient.call("git.prClose", { workspaceId, prNumber: pullRequest.number });
  showResult(workspaceId, { ...pullRequest, githubState: "CLOSED", status: "closed" });
}

function refreshTracked(workspaceId: string): void {
  void rendererQueryClient.invalidateQueries({ queryKey: pullRequestQueries.tracked(workspaceId).queryKey });
}

/** Stops tracking a pull request an agent or the user registered. */
export async function unwatchPullRequest({ workspaceId, reference }: { workspaceId: string; reference: string }) {
  await daemonClient.call("workspace.unwatchPullRequest", { workspaceId, reference });
  refreshTracked(workspaceId);
}

/** What is open on a pull request for its author: review comments ("reviews") or failed checks ("checks"). */
export type PullRequestFeedbackFocus = "reviews" | "checks";

/** Reads a pull request's open feedback as a prompt for an agent. */
export async function readPullRequestFeedback(input: {
  workspaceId: string;
  reference: string;
  focus: PullRequestFeedbackFocus;
}): Promise<string> {
  const result = await daemonClient.call("workspace.readPullRequestFeedback", input);
  return result.prompt;
}
