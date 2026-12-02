/**
 * File tree reactions to daemon facts: file changes, daemon reconnects and workspace view
 * invalidation bump the file tree refresh version for the affected worktrees.
 */
import { getWorkspaces, subscribeWorkspaceViewInvalidation } from "@renderer/domains/workspace";
import { type SubscribeDaemonEvent, subscribeDaemonConnectionStatus, subscribeDaemonEvent } from "@renderer/events";
import { fileTreeStore } from "../state/fileTreeStore";

function refreshFileTree(worktreePath: string, changedRelativePaths: string[] = []): void {
  fileTreeStore.getState().incrementFileTreeRefreshVersion(worktreePath, changedRelativePaths);
}

/** Starts the file tree event handlers; `subscribe` is the daemon event source (tests pass a fake). */
export function startFileTreeEventHandlers(subscribe: SubscribeDaemonEvent = subscribeDaemonEvent): () => void {
  const stopFilesChanged = subscribe("workspace.files.changed", ({ workspaceWorktreePath, changedRelativePaths }) => {
    refreshFileTree(workspaceWorktreePath, changedRelativePaths);
  });
  const stopInvalidation = subscribeWorkspaceViewInvalidation((worktreePaths) => {
    for (const worktreePath of worktreePaths) {
      refreshFileTree(worktreePath);
    }
  });

  // Changes made while the daemon was unreachable sent no events: reload every tree on reconnect.
  let wasDisconnected = false;
  const stopConnectionStatus = subscribeDaemonConnectionStatus((status) => {
    if (status === "disconnected") {
      wasDisconnected = true;
      return;
    }
    if (status === "connected" && wasDisconnected) {
      wasDisconnected = false;
      for (const workspace of getWorkspaces()) {
        refreshFileTree(workspace.localPath);
      }
    }
  });

  return () => {
    stopFilesChanged();
    stopInvalidation();
    stopConnectionStatus();
  };
}
