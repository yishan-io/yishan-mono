/**
 * Git reactions to daemon facts: git and file changes (coalesced per worktree), branch moves,
 * pull request updates and daemon reconnects bump the git refresh version or update the git projection.
 */
import { getWorkspaces } from "@renderer/domains/workspace";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { daemonClient } from "@renderer/transport/daemon";
import { type SubscribeDaemonEvent, subscribeDaemonEvent } from "@renderer/transport/daemon/events";
import { branchQueries } from "../queries/branchQueries";
import { pullRequestQueries } from "../queries/pullRequestQueries";
import { gitProjectionStore } from "../state/gitProjectionStore";

const GIT_REFRESH_COALESCE_MS = 2_000;

/** Takes the new current branch, or reads it again when the event does not say. */
function updateCurrentBranch(workspaceId: string, branch: string | undefined): void {
  const { queryKey } = branchQueries.current(workspaceId);
  if (branch === undefined) void rendererQueryClient.invalidateQueries({ queryKey });
  else rendererQueryClient.setQueryData(queryKey, branch);
}

/** Starts the git event handlers; `subscribe` is the daemon event source (tests pass a fake). */
export function startGitEventHandlers(subscribe: SubscribeDaemonEvent = subscribeDaemonEvent): () => void {
  const refreshTimersByWorktreePath = new Map<string, ReturnType<typeof setTimeout>>();

  // Bursts of git and file events for one worktree become one refresh.
  const scheduleGitRefresh = (worktreePath: string) => {
    if (refreshTimersByWorktreePath.has(worktreePath)) {
      return;
    }
    const timeoutId = setTimeout(() => {
      refreshTimersByWorktreePath.delete(worktreePath);
      gitProjectionStore.getState().incrementGitRefreshVersion(worktreePath);
    }, GIT_REFRESH_COALESCE_MS);
    refreshTimersByWorktreePath.set(worktreePath, timeoutId);
  };

  const stopGitChanged = subscribe(
    "git.changed",
    ({ workspaceId, workspaceWorktreePath, affectsBranch = true, currentBranch }) => {
      scheduleGitRefresh(workspaceWorktreePath);
      if (!affectsBranch) {
        return;
      }
      const resolvedId =
        workspaceId ?? getWorkspaces().find((workspace) => workspace.localPath === workspaceWorktreePath)?.id;
      if (resolvedId) {
        updateCurrentBranch(resolvedId, currentBranch);
      }
    },
  );
  const stopFilesChanged = subscribe("workspace.files.changed", ({ workspaceWorktreePath }) => {
    scheduleGitRefresh(workspaceWorktreePath);
  });
  const stopPullRequestUpdated = subscribe("workspace.pullRequest.updated", ({ workspaceId, pullRequest }) => {
    rendererQueryClient.setQueryData(pullRequestQueries.live(workspaceId).queryKey, pullRequest ?? null);
    void rendererQueryClient.invalidateQueries({ queryKey: pullRequestQueries.history(workspaceId).queryKey });
  });

  // Changes made while the daemon was unreachable sent no events: refresh every worktree on reconnect.
  let wasDisconnected = false;
  const stopConnectionStatus = daemonClient.subscribeConnectionStatus((status) => {
    if (status === "disconnected") {
      wasDisconnected = true;
      return;
    }
    if (status === "connected" && wasDisconnected) {
      wasDisconnected = false;
      for (const workspace of getWorkspaces()) {
        scheduleGitRefresh(workspace.localPath);
      }
    }
  });

  return () => {
    stopGitChanged();
    stopFilesChanged();
    stopPullRequestUpdated();
    stopConnectionStatus();
    for (const timeoutId of refreshTimersByWorktreePath.values()) {
      clearTimeout(timeoutId);
    }
    refreshTimersByWorktreePath.clear();
  };
}
