/**
 * File tree reactions to daemon facts: file changes, git changes (for the git status badges),
 * daemon reconnects and workspace view invalidation bump the file tree versions of the affected
 * worktrees.
 */
import { getWorkspaces, subscribeWorkspaceViewInvalidation } from "@renderer/domains/workspace";
import { daemonClient } from "@renderer/transport/daemon";
import { type SubscribeDaemonEvent, subscribeDaemonEvent } from "@renderer/transport/daemon/events";
import { fileTreeStore } from "../state/fileTreeStore";

/** Bursts of git and file events for one worktree become one badge reload. */
const GIT_STATUS_COALESCE_MS = 2_000;

function refreshWorktree(worktreePath: string, changedRelativePaths: string[] = []): void {
  fileTreeStore.getState().incrementFileTreeRefreshVersion(worktreePath, changedRelativePaths);
  fileTreeStore.getState().incrementGitStatusVersion(worktreePath);
}

/** Starts the file tree event handlers; `subscribe` is the daemon event source (tests pass a fake). */
export function startFileTreeEventHandlers(subscribe: SubscribeDaemonEvent = subscribeDaemonEvent): () => void {
  const gitStatusTimersByWorktreePath = new Map<string, ReturnType<typeof setTimeout>>();
  const scheduleGitStatusRefresh = (worktreePath: string) => {
    if (gitStatusTimersByWorktreePath.has(worktreePath)) {
      return;
    }
    const timeoutId = setTimeout(() => {
      gitStatusTimersByWorktreePath.delete(worktreePath);
      fileTreeStore.getState().incrementGitStatusVersion(worktreePath);
    }, GIT_STATUS_COALESCE_MS);
    gitStatusTimersByWorktreePath.set(worktreePath, timeoutId);
  };

  const stopFilesChanged = subscribe("workspace.files.changed", ({ workspaceWorktreePath, changedRelativePaths }) => {
    fileTreeStore.getState().incrementFileTreeRefreshVersion(workspaceWorktreePath, changedRelativePaths);
    scheduleGitStatusRefresh(workspaceWorktreePath);
  });
  const stopGitChanged = subscribe("git.changed", ({ workspaceWorktreePath }) => {
    scheduleGitStatusRefresh(workspaceWorktreePath);
  });
  const stopInvalidation = subscribeWorkspaceViewInvalidation((worktreePaths) => {
    for (const worktreePath of worktreePaths) {
      refreshWorktree(worktreePath);
    }
  });

  // Changes made while the daemon was unreachable sent no events: reload every tree on reconnect.
  let wasDisconnected = false;
  const stopConnectionStatus = daemonClient.subscribeConnectionStatus((status) => {
    if (status === "disconnected") {
      wasDisconnected = true;
      return;
    }
    if (status === "connected" && wasDisconnected) {
      wasDisconnected = false;
      for (const workspace of getWorkspaces()) {
        refreshWorktree(workspace.localPath);
      }
    }
  });

  return () => {
    stopFilesChanged();
    stopGitChanged();
    stopInvalidation();
    stopConnectionStatus();
    for (const timeoutId of gitStatusTimersByWorktreePath.values()) {
      clearTimeout(timeoutId);
    }
    gitStatusTimersByWorktreePath.clear();
  };
}
