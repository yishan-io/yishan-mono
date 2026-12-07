import { Box, Stack } from "@mui/material";

import { useWorkspace, workspaceStore } from "@renderer/domains/workspace";
import { PaneLoadingBar } from "@renderer/ui/common/PaneLoadingBar";
import PullRequestEmptyState from "@renderer/ui/git/PullRequestEmptyState";
import type { GitHubStatus } from "@shared/contracts/generated/daemon";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { pullRequestQueries } from "../../queries/pullRequestQueries";
import { registeredPullRequests, untrackedHistory } from "../../queries/trackedPullRequests";
import { GitHubStatusAlert } from "./GitHubStatusAlert";
import { useRefreshPullRequest } from "./PullRequestHeader";
import PullRequestHistory from "./PullRequestHistory";
import { TrackedPullRequests } from "./TrackedPullRequests";

/**
 * The workspace's pull requests: the ones it tracks (its branch's in full, then the agents'), and the history of
 * those it no longer tracks.
 */
export function PullRequestTabView({ active = true }: { active?: boolean }) {
  const workspaceId = workspaceStore((state) => state.activeWorkspaceId);
  const workspace = useWorkspace(workspaceId);
  const { data: live } = useQuery({
    ...pullRequestQueries.live(workspaceId),
    enabled: active && Boolean(workspace?.localPath) && workspace?.kind !== "folder",
  });
  const history = useQuery({ ...pullRequestQueries.history(workspaceId), enabled: active && Boolean(workspaceId) });
  const { data: tracked } = useQuery({
    ...pullRequestQueries.tracked(workspaceId),
    enabled: active && Boolean(workspaceId),
  });
  const branch = live ?? undefined;
  const others = useMemo(() => registeredPullRequests(tracked?.pullRequests ?? [], branch), [tracked, branch]);
  const past = useMemo(
    () =>
      untrackedHistory(history.data ?? [], [
        ...(branch ? [branch] : []),
        ...(tracked?.pullRequests ?? []).map((entry) => entry.pullRequest),
      ]),
    [history.data, branch, tracked],
  );
  const status = tracked?.githubStatus;
  const isTracking = Boolean(branch) || others.length > 0;

  if (history.isLoading && !isTracking) {
    return <PaneLoadingBar />;
  }

  if (!isTracking && past.length === 0) {
    return <NoPullRequest workspaceId={workspaceId} status={status} />;
  }

  return (
    <Box sx={{ flex: 1, minWidth: 0, minHeight: 0, overflow: "auto", px: 2, py: 1.5 }}>
      <Stack spacing={2}>
        {status ? <GitHubStatusAlert status={status} /> : null}
        <TrackedPullRequests workspaceId={workspaceId} branch={branch} others={others} />
        <PullRequestHistory pastPullRequests={past} showTopDivider={isTracking} />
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
