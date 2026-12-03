import { Box, Stack } from "@mui/material";

import { useWorkspace, workspaceStore } from "@renderer/domains/workspace";
import { PaneLoadingBar } from "@renderer/ui/common/PaneLoadingBar";
import PullRequestEmptyState from "@renderer/ui/git/PullRequestEmptyState";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { pullRequestQueries } from "../../queries/pullRequestQueries";
import PullRequestChecks from "./PullRequestChecks";
import PullRequestDeployments from "./PullRequestDeployments";
import { PullRequestHeader } from "./PullRequestHeader";
import PullRequestHistory from "./PullRequestHistory";
import { derivePullRequestTabState } from "./pullRequestTabState";
import { useRefreshPullRequest } from "./useRefreshPullRequest";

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
  const pullRequest = live ?? undefined;
  const derivedState = useMemo(() => derivePullRequestTabState(pullRequest, history.data), [history.data, pullRequest]);

  if (history.isLoading && derivedState.isEmpty) {
    return <PaneLoadingBar />;
  }

  if (derivedState.isEmpty) {
    return <NoPullRequest workspaceId={workspaceId} />;
  }

  return (
    <Box sx={{ flex: 1, minWidth: 0, minHeight: 0, overflow: "auto", px: 2, py: 1.5 }}>
      <Stack spacing={2}>
        {pullRequest || derivedState.bestOpenHistoryPr ? (
          <>
            <PullRequestHeader workspaceId={workspaceId} pullRequest={pullRequest} state={derivedState} />
            <PullRequestChecks checks={derivedState.checks} />
            <PullRequestDeployments deployments={derivedState.deployments} />
          </>
        ) : null}

        {derivedState.hasHistory ? (
          <PullRequestHistory
            pastPullRequests={derivedState.pastPullRequests}
            showTopDivider={Boolean(pullRequest || derivedState.bestOpenHistoryPr)}
          />
        ) : null}
      </Stack>
    </Box>
  );
}

function NoPullRequest({ workspaceId }: { workspaceId: string }) {
  const { isRefreshing, error, refresh } = useRefreshPullRequest(workspaceId);

  return (
    <PullRequestEmptyState
      actionError={error}
      isRefreshing={isRefreshing}
      onRefresh={refresh}
      worktreePath={useWorkspace(workspaceId)?.localPath || undefined}
    />
  );
}
