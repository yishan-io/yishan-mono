import { Box, Stack } from "@mui/material";

import { useWorkspace, workspaceStore } from "@renderer/domains/workspace";
import { PaneLoadingBar } from "@renderer/ui/common/PaneLoadingBar";
import PullRequestEmptyState from "@renderer/ui/git/PullRequestEmptyState";
import type { GitHubStatus } from "@shared/contracts/generated/daemon";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { pullRequestQueries } from "../../queries/pullRequestQueries";
import { registeredPullRequests } from "../../queries/trackedPullRequests";
import { AddPullRequest } from "./AddPullRequest";
import { GitHubStatusAlert } from "./GitHubStatusAlert";
import { MergeControls } from "./MergeControls";
import { PullRequestHeader, useRefreshPullRequest } from "./PullRequestHeader";
import PullRequestHistory from "./PullRequestHistory";
import { PullRequestChecks, PullRequestDeployments } from "./PullRequestStatus";
import { TrackedPullRequests } from "./TrackedPullRequests";
import { derivePullRequestTabState } from "./pullRequestTabState";

/** Renders pull request, checks, and deployment details for the selected workspace. */
export function PullRequestTabView({ active = true }: { active?: boolean }) {
  const workspaceId = workspaceStore((state) => state.activeWorkspaceId);
  const workspace = useWorkspace(workspaceId);
  const { data: live } = useQuery({
    ...pullRequestQueries.live(workspaceId),
    enabled: active && Boolean(workspace?.localPath) && workspace?.kind !== "folder",
  });

  // The history is only an addition: without it the tab shows the live pull request alone.
  const history = useQuery({ ...pullRequestQueries.history(workspaceId), enabled: active && Boolean(workspaceId) });
  const { data: tracked } = useQuery({
    ...pullRequestQueries.tracked(workspaceId),
    enabled: active && Boolean(workspaceId),
  });
  const pullRequest = live ?? undefined;
  const others = useMemo(
    () => registeredPullRequests(tracked?.pullRequests ?? [], pullRequest),
    [tracked, pullRequest],
  );
  // Registered pull requests are recorded too; they are listed with the tracked ones, not as the branch's.
  const branchHistory = useMemo(
    () =>
      history.data?.filter(
        (row) =>
          !others.some(
            ({ pullRequest: pr }) =>
              String(pr.number) === row.prId &&
              (pr.nameWithOwner ?? "").toLowerCase() === row.nameWithOwner.toLowerCase(),
          ),
      ),
    [history.data, others],
  );
  const derivedState = useMemo(
    () => derivePullRequestTabState(pullRequest, branchHistory),
    [branchHistory, pullRequest],
  );
  const status = tracked?.githubStatus;

  if (history.isLoading && derivedState.isEmpty) {
    return <PaneLoadingBar />;
  }

  if (derivedState.isEmpty && others.length === 0) {
    return <NoPullRequest workspaceId={workspaceId} status={status} />;
  }

  return (
    <Box sx={{ flex: 1, minWidth: 0, minHeight: 0, overflow: "auto", px: 2, py: 1.5 }}>
      <Stack spacing={2}>
        {status ? <GitHubStatusAlert status={status} /> : null}
        {pullRequest || derivedState.bestOpenHistoryPr ? (
          <>
            <PullRequestHeader workspaceId={workspaceId} state={derivedState} />
            <PullRequestChecks checks={derivedState.checks} />
            {/* In the order things happen: checks are read before merging; deployments follow the merge. */}
            {derivedState.prOpen && workspace?.localPath ? (
              <MergeControls workspaceId={workspaceId} pullRequest={pullRequest} state={derivedState} />
            ) : null}
            <PullRequestDeployments deployments={derivedState.deployments} />
          </>
        ) : null}

        <TrackedPullRequests
          workspaceId={workspaceId}
          tracked={others}
          repository={pullRequest?.nameWithOwner}
          showTopDivider={Boolean(pullRequest || derivedState.bestOpenHistoryPr)}
        />

        {derivedState.hasHistory ? (
          <PullRequestHistory pastPullRequests={derivedState.pastPullRequests} showTopDivider />
        ) : null}
      </Stack>
    </Box>
  );
}

function NoPullRequest({ workspaceId, status }: { workspaceId: string; status?: GitHubStatus | null }) {
  const { isRefreshing, error, refresh } = useRefreshPullRequest(workspaceId);

  return (
    <PullRequestEmptyState
      actionError={error}
      isRefreshing={isRefreshing}
      onRefresh={refresh}
      worktreePath={useWorkspace(workspaceId)?.localPath || undefined}
      status={status ? <GitHubStatusAlert status={status} /> : null}
      addPullRequest={<AddPullRequest workspaceId={workspaceId} />}
    />
  );
}
