import { Box, Stack } from "@mui/material";

import { useWorkspace, workspaceStore } from "@renderer/domains/workspace";
import { PaneLoadingBar } from "@renderer/ui/common/PaneLoadingBar";
import PullRequestEmptyState from "@renderer/ui/git/PullRequestEmptyState";
import { useQuery } from "@tanstack/react-query";
import type { GitHubStatus } from "@yishan-io/core/daemon/generated";
import { isOpen } from "@yishan-io/core/git";
import { useMemo } from "react";
import { pastPullRequests } from "../../queries/pullRequestAttention";
import { pullRequestQueries } from "../../queries/pullRequestQueries";
import { BranchPullRequest } from "./BranchPullRequest";
import { GitHubStatusAlert } from "./GitHubStatusAlert";
import { useRefreshPullRequest } from "./PullRequestHeader";
import PullRequestHistory from "./PullRequestHistory";

/**
 * The workspace's pull request in full while it is open, then the history: its earlier pull requests and the
 * current one once merged or closed.
 */
export function PullRequestTabView({ active = true }: { active?: boolean }) {
  const workspaceId = workspaceStore((state) => state.activeWorkspaceId);
  const workspace = useWorkspace(workspaceId);
  const { data: live } = useQuery({
    ...pullRequestQueries.live(workspaceId),
    enabled: active && Boolean(workspace?.localPath) && workspace?.kind !== "folder",
  });
  const history = useQuery({ ...pullRequestQueries.history(workspaceId), enabled: active && Boolean(workspaceId) });
  const { data: current } = useQuery({
    ...pullRequestQueries.current(workspaceId),
    enabled: active && Boolean(workspaceId),
  });

  const pullRequest = live && isOpen(live) ? live : undefined;
  const past = useMemo(() => pastPullRequests(history.data ?? [], pullRequest), [history.data, pullRequest]);
  const status = current?.githubStatus;

  if (history.isLoading && !pullRequest) {
    return <PaneLoadingBar />;
  }

  if (!pullRequest && past.length === 0) {
    return <NoPullRequest workspaceId={workspaceId} status={status} />;
  }

  return (
    <Box sx={{ flex: 1, minWidth: 0, minHeight: 0, overflow: "auto", px: 2, py: 1.5 }}>
      <Stack spacing={2}>
        {status ? <GitHubStatusAlert status={status} /> : null}
        {pullRequest ? <BranchPullRequest workspaceId={workspaceId} pullRequest={pullRequest} /> : null}
        <PullRequestHistory pastPullRequests={past} showTopDivider={Boolean(pullRequest)} />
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
    />
  );
}
