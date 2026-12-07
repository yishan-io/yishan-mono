import { Stack } from "@mui/material";
import { useWorkspace } from "@renderer/domains/workspace";
import type { WorkspacePullRequest } from "@shared/contracts/generated/daemon";
import { MergeControls } from "./MergeControls";
import { PullRequestHeader } from "./PullRequestHeader";
import { PullRequestChecks, PullRequestDeployments } from "./PullRequestStatus";
import { derivePullRequestTabState } from "./pullRequestTabState";

/** The branch's pull request in full: title, branches, checks, merge controls and deployments. */
export function BranchPullRequest({
  workspaceId,
  pullRequest,
}: { workspaceId: string; pullRequest: WorkspacePullRequest }) {
  const hasWorktree = Boolean(useWorkspace(workspaceId)?.localPath);
  const state = derivePullRequestTabState(pullRequest);

  return (
    <Stack spacing={2}>
      <PullRequestHeader workspaceId={workspaceId} state={state} />
      <PullRequestChecks checks={state.checks} />
      {/* In the order things happen: checks are read before merging; deployments follow the merge. */}
      {state.prOpen && hasWorktree ? (
        <MergeControls workspaceId={workspaceId} pullRequest={pullRequest} state={state} />
      ) : null}
      <PullRequestDeployments deployments={state.deployments} />
    </Stack>
  );
}
