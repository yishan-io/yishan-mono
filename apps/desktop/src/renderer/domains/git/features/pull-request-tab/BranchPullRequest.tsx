import { Box, Stack } from "@mui/material";
import { useWorkspace } from "@renderer/domains/workspace";
import type { WorkspacePullRequest } from "@yishan-io/core/daemon/generated";
import { MergeControls } from "./MergeControls";
import { PullRequestHeader } from "./PullRequestHeader";
import { PULL_REQUEST_INSET } from "./PullRequestSection";
import { PullRequestChecks, PullRequestDeployments } from "./PullRequestStatus";
import { derivePullRequestTabState } from "./pullRequestTabState";
import { ReviewThreads } from "./ReviewThreads";
import { SendToAgentButton } from "./SendToAgentButton";

/** The branch's pull request in full: title, branches, checks, review threads, merge controls and deployments. */
export function BranchPullRequest({
  workspaceId,
  pullRequest,
}: {
  workspaceId: string;
  pullRequest: WorkspacePullRequest;
}) {
  const hasWorktree = Boolean(useWorkspace(workspaceId)?.localPath);
  const state = derivePullRequestTabState(pullRequest);
  // The pane's one solid button: comments are what most often wait for the person.
  const sendReviews =
    (pullRequest.unresolvedReviewThreads ?? 0) > 0 ? (
      <SendToAgentButton workspaceId={workspaceId} pullRequest={pullRequest} focus="reviews" variant="button" />
    ) : null;

  return (
    <Stack spacing={2}>
      <PullRequestHeader workspaceId={workspaceId} state={state} />
      <PullRequestChecks
        checks={state.checks}
        failedAction={<SendToAgentButton workspaceId={workspaceId} pullRequest={pullRequest} focus="checks" />}
      />
      <ReviewThreads pullRequest={pullRequest} />
      {/* In the order things happen: checks are read before merging; deployments follow the merge. */}
      {state.prOpen && hasWorktree ? (
        <MergeControls workspaceId={workspaceId} pullRequest={pullRequest} state={state} trailing={sendReviews} />
      ) : sendReviews ? (
        <Box sx={{ pl: PULL_REQUEST_INSET }}>{sendReviews}</Box>
      ) : null}
      <PullRequestDeployments deployments={state.deployments} />
    </Stack>
  );
}
