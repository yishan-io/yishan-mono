import { Box, Stack } from "@mui/material";

import { useWorkspace } from "@renderer/domains/workspace";
import { PaneLoadingBar } from "@renderer/ui/common/PaneLoadingBar";
import PullRequestEmptyState from "@renderer/ui/git/PullRequestEmptyState";
import { useMemo } from "react";
import PullRequestChecksSection from "./PullRequestChecksSection";
import PullRequestDeploymentsSection from "./PullRequestDeploymentsSection";
import { PullRequestHeaderSection } from "./PullRequestHeaderSection";
import PullRequestHistorySection from "./PullRequestHistorySection";
import { derivePullRequestTabState } from "./pullRequestTabState";
import { useRefreshPullRequest } from "./useRefreshPullRequest";
import { useWorkspacePullRequestState } from "./useWorkspacePullRequestState";

/** Renders pull request, checks, and deployment details for the selected workspace. */
export function PullRequestTabView({ active = true }: { active?: boolean }) {
  const { selectedWorkspaceId, pullRequest, historicalPullRequests, isLoading } = useWorkspacePullRequestState(active);
  const derivedState = useMemo(
    () => derivePullRequestTabState(pullRequest, historicalPullRequests),
    [historicalPullRequests, pullRequest],
  );

  if (isLoading && derivedState.isEmpty) {
    return <PaneLoadingBar />;
  }

  if (derivedState.isEmpty) {
    return <NoPullRequest workspaceId={selectedWorkspaceId} />;
  }

  return (
    <Box sx={{ flex: 1, minWidth: 0, minHeight: 0, overflow: "auto", px: 2, py: 1.5 }}>
      <Stack spacing={2}>
        {pullRequest || derivedState.bestOpenHistoryPr ? (
          <>
            <PullRequestHeaderSection
              workspaceId={selectedWorkspaceId}
              pullRequest={pullRequest}
              state={derivedState}
            />
            <PullRequestChecksSection checks={derivedState.checks} />
            <PullRequestDeploymentsSection deployments={derivedState.deployments} />
          </>
        ) : null}

        {derivedState.hasHistory ? (
          <PullRequestHistorySection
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
