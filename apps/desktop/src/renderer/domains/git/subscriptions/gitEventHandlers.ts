/**
 * Git reactions to daemon facts: git and file changes (coalesced per worktree), branch moves,
 * pull request updates, daemon reconnects and workspace view invalidation all bump the git refresh
 * version or update the git projection.
 */
import { getWorkspaces, subscribeWorkspaceViewInvalidation } from "@renderer/domains/workspace";
import { subscribeConnectionStatus } from "@renderer/transport/daemon";
import { type SubscribeDaemonEvent, subscribeDaemonEvent } from "@renderer/transport/daemon/events";
import { inspectGitRepository } from "../commands/gitCommands";
import { gitProjectionStore } from "../state/gitProjectionStore";

const GIT_REFRESH_COALESCE_MS = 2_000;

async function refreshCurrentBranch(workspaceId: string, currentBranch: string | undefined): Promise<void> {
  if (currentBranch !== undefined) {
    gitProjectionStore.getState().setWorkspaceCurrentBranch(workspaceId, currentBranch);
    return;
  }
  try {
    const result = await inspectGitRepository({ workspaceId });
    gitProjectionStore.getState().setWorkspaceCurrentBranch(workspaceId, result.currentBranch ?? "");
  } catch {
    // Non-fatal: the branch stays stale until the next git.changed event.
  }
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
        void refreshCurrentBranch(resolvedId, currentBranch);
      }
    },
  );
  const stopFilesChanged = subscribe("workspace.files.changed", ({ workspaceWorktreePath }) => {
    scheduleGitRefresh(workspaceWorktreePath);
  });
  const stopPullRequestUpdated = subscribe("workspace.pullRequest.updated", ({ workspaceId, pullRequest }) => {
    gitProjectionStore.getState().setWorkspacePullRequest(workspaceId, pullRequest);
  });
  const stopInvalidation = subscribeWorkspaceViewInvalidation((worktreePaths) => {
    for (const worktreePath of worktreePaths) {
      gitProjectionStore.getState().incrementGitRefreshVersion(worktreePath);
    }
  });

  // Changes made while the daemon was unreachable sent no events: refresh every worktree on reconnect.
  let wasDisconnected = false;
  const stopConnectionStatus = subscribeConnectionStatus((status) => {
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
    stopInvalidation();
    stopConnectionStatus();
    for (const timeoutId of refreshTimersByWorktreePath.values()) {
      clearTimeout(timeoutId);
    }
    refreshTimersByWorktreePath.clear();
  };
}
