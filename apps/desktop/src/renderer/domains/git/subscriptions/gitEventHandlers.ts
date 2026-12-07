import { getWorkspaces } from "@renderer/domains/workspace";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { daemonClient } from "@renderer/transport/daemon";
import { type SubscribeDaemonEvent, subscribeDaemonEvent } from "@renderer/transport/daemon/events";
import { branchQueries } from "../queries/branchQueries";
import { changeQueries } from "../queries/changeQueries";
import { pullRequestQueries } from "../queries/pullRequestQueries";

const COALESCE_MS = 2_000;

/** Takes the new current branch, or reads it again when the event does not say. */
function updateCurrentBranch(workspaceId: string, branch: string | undefined): void {
  const { queryKey } = branchQueries.current(workspaceId);
  if (branch === undefined) void rendererQueryClient.invalidateQueries({ queryKey });
  else rendererQueryClient.setQueryData(queryKey, branch);
}

/**
 * Keeps the git queries up to date with the daemon: git and file changes, branch moves, pull requests,
 * and what happened while it was unreachable. `subscribe` is the daemon event source (tests pass a fake).
 */
export function startGitEventHandlers(subscribe: SubscribeDaemonEvent = subscribeDaemonEvent): () => void {
  let stopped = false;
  /** The worktrees being refreshed, and whether an event asks for (another) refresh. */
  const isOutdatedByPath = new Map<string, boolean>();

  // Bursts of events for one worktree become one refresh. An event during a refresh asks for another one
  // instead of restarting it, which steady events would never let finish.
  const refreshChanges = async (worktreePath: string) => {
    const isRefreshing = isOutdatedByPath.has(worktreePath);
    isOutdatedByPath.set(worktreePath, true);
    if (isRefreshing) return;

    while (isOutdatedByPath.get(worktreePath)) {
      await new Promise((resolve) => setTimeout(resolve, COALESCE_MS));
      if (stopped) return;
      isOutdatedByPath.set(worktreePath, false);
      const workspaces = getWorkspaces().filter((workspace) => workspace.localPath === worktreePath);
      await Promise.all(
        workspaces.map(({ id }) => rendererQueryClient.invalidateQueries({ queryKey: changeQueries.key(id) })),
      );
    }
    isOutdatedByPath.delete(worktreePath);
  };

  const stopGitChanged = subscribe(
    "git.changed",
    ({ workspaceId, workspaceWorktreePath, affectsBranch = true, currentBranch }) => {
      void refreshChanges(workspaceWorktreePath);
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
    void refreshChanges(workspaceWorktreePath);
  });
  const refreshTracked = (workspaceId: string) =>
    void rendererQueryClient.invalidateQueries({ queryKey: pullRequestQueries.tracked(workspaceId).queryKey });
  const stopPullRequestUpdated = subscribe("workspace.pullRequest.updated", ({ workspaceId, pullRequest }) => {
    rendererQueryClient.setQueryData(pullRequestQueries.live(workspaceId).queryKey, pullRequest ?? null);
    void rendererQueryClient.invalidateQueries({ queryKey: pullRequestQueries.history(workspaceId).queryKey });
    refreshTracked(workspaceId);
  });
  const stopTrackedUpdated = subscribe("workspace.trackedPullRequest.updated", ({ workspaceId }) => {
    refreshTracked(workspaceId);
    void rendererQueryClient.invalidateQueries({ queryKey: pullRequestQueries.history(workspaceId).queryKey });
  });
  const stopGitHubStatus = subscribe("workspace.githubStatus.changed", ({ workspaceId }) =>
    refreshTracked(workspaceId),
  );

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
        if (workspace.localPath) void refreshChanges(workspace.localPath);
      }
    }
  });

  return () => {
    stopped = true;
    stopGitChanged();
    stopFilesChanged();
    stopPullRequestUpdated();
    stopTrackedUpdated();
    stopGitHubStatus();
    stopConnectionStatus();
  };
}
