/**
 * Workspace event handlers — owns all workspace-family daemon events: git
 * changes, workspace file changes, workspace creation, PR updates, snapshot
 * invalidation and daemon-reconnect recovery, plus the refresh deduplication
 * and snapshot refresh policy. It subscribes to the daemon events itself.
 */
import type { DaemonEventPayload } from "../../../../shared/contracts/daemonEvents";

import { gitProjectionStore, inspectGitRepository } from "@renderer/domains/git";
import { openTab } from "@renderer/domains/workbench";
import { type SubscribeDaemonEvent, subscribeDaemonConnectionStatus, subscribeDaemonEvent } from "@renderer/events";

import { fileTreeStore } from "@renderer/domains/files";
import { sessionStore } from "@renderer/domains/session";
import { workspaceCreateProgressStore } from "../../../domains/workspace/state/workspaceCreateProgressStore";
import { enqueueWorkspaceErrorNotice } from "../../../domains/workspace/state/workspaceLifecycleNoticeStore";
import { removeWorkspace } from "../commands/workspaceCaches";
import { notifyLifecycleScriptWarnings } from "../commands/workspaceCreateCommand";
import { refreshWorkspaceLists } from "../queries/workspaceListRefresh";
import { getWorkspace, getWorkspaces } from "../state/workspaceLookups";

const GIT_REFRESH_COALESCE_MS = 2_000;
const WORKSPACE_SNAPSHOT_REFRESH_DEBOUNCE_MS = 300;

type WorkspaceCreateStartedPayload = DaemonEventPayload<"workspace.create.started">;
type WorkspaceCreateProgressPayload = DaemonEventPayload<"workspace.create.progress">;
type WorkspaceCreateCompletedPayload = DaemonEventPayload<"workspace.create.completed">;
type WorkspaceCreateFailedPayload = DaemonEventPayload<"workspace.create.failed">;
type WorkspacePullRequestUpdatedPayload = DaemonEventPayload<"workspace.pullRequest.updated">;
type WorkspaceSnapshotChangedPayload = DaemonEventPayload<"workspace.snapshot.changed">;
type WorkspaceStateChangedPayload = DaemonEventPayload<"workspace.state.changed">;

export type WorkspaceEventDependencies = {
  subscribeDaemonConnectionStatus?: (
    listener: (status: "connected" | "connecting" | "disconnected") => void,
  ) => () => void;
  /** The daemon event source; tests pass a fake one. */
  subscribe?: SubscribeDaemonEvent;
  listWorkspaceWorktreePaths?: () => string[];
  resolveWorkspaceIdByWorktreePath?: (worktreePath: string) => string | undefined;
  refreshWorkspaceCurrentBranch?: (workspaceId: string, currentBranch?: string) => Promise<void>;
  incrementFileTreeRefreshVersion?: (workspaceWorktreePath?: string, changedRelativePaths?: string[]) => void;
  incrementGitRefreshVersion?: (workspaceWorktreePath: string) => void;
  applyWorkspaceCreateStartedEvent?: (payload: WorkspaceCreateStartedPayload) => void;
  applyWorkspaceCreateProgressEvent?: (payload: WorkspaceCreateProgressPayload) => void;
  applyWorkspaceCreateCompletedEvent?: (payload: WorkspaceCreateCompletedPayload) => boolean;
  applyWorkspaceCreateFailedEvent?: (payload: WorkspaceCreateFailedPayload) => void;
  setWorkspacePullRequest?: (
    workspaceId: string,
    pullRequest: WorkspacePullRequestUpdatedPayload["pullRequest"],
  ) => void;
  /** Refetches the workspace lists; tests pass a fake. */
  refreshWorkspaceLists?: () => Promise<void>;
  getSelectedOrganizationId?: () => string | undefined;
  workspaceExistsLocally?: (workspaceId: string) => boolean;
};

/**
 * Default dependencies: the real daemon events, list refresh and store actions.
 */
export const DEFAULT_WORKSPACE_EVENT_DEPENDENCIES = {
  subscribe: subscribeDaemonEvent,
  refreshWorkspaceLists,
  subscribeDaemonConnectionStatus,

  listWorkspaceWorktreePaths: () =>
    getWorkspaces()
      .map((workspace) => workspace.worktreePath?.trim() ?? "")
      .filter((workspaceWorktreePath) => workspaceWorktreePath.length > 0),
  resolveWorkspaceIdByWorktreePath: (worktreePath) => {
    const normalized = worktreePath.trim();
    return getWorkspaces().find((ws) => ws.worktreePath?.trim() === normalized)?.id;
  },
  refreshWorkspaceCurrentBranch: async (workspaceId, currentBranch) => {
    if (currentBranch !== undefined) {
      gitProjectionStore.getState().setWorkspaceCurrentBranch(workspaceId, currentBranch);
      return;
    }
    try {
      const result = await inspectGitRepository({ workspaceId });
      gitProjectionStore.getState().setWorkspaceCurrentBranch(workspaceId, result.currentBranch ?? "");
    } catch {
      // Non-fatal: cache stays stale until the next gitChanged event.
    }
  },
  incrementFileTreeRefreshVersion: (workspaceWorktreePath, changedRelativePaths) => {
    fileTreeStore.getState().incrementFileTreeRefreshVersion(workspaceWorktreePath, changedRelativePaths);
  },
  incrementGitRefreshVersion: (workspaceWorktreePath) => {
    gitProjectionStore.getState().incrementGitRefreshVersion(workspaceWorktreePath);
  },
  applyWorkspaceCreateStartedEvent: (payload) => {
    workspaceCreateProgressStore.getState().startWorkspaceCreateProgress(payload.workspaceId);
  },
  applyWorkspaceCreateProgressEvent: (payload) => {
    workspaceCreateProgressStore.getState().applyWorkspaceCreateProgressEvent(payload);
  },
  applyWorkspaceCreateCompletedEvent: (payload) => {
    workspaceCreateProgressStore.getState().clearWorkspaceCreateProgress(payload.workspaceId);
    notifyLifecycleScriptWarnings(getWorkspace(payload.workspaceId)?.name ?? "", payload.lifecycleScriptWarnings);

    const taskRunSessionId = payload.taskRunSessionId?.trim();
    if (taskRunSessionId && payload.worktreePath) {
      openTab({
        workspaceId: payload.workspaceId,
        kind: "agent-chat",
        ...(payload.taskRunTitle?.trim() ? { title: payload.taskRunTitle.trim() } : {}),
        cwd: payload.worktreePath,
        sessionId: taskRunSessionId,
      });
    }

    return false;
  },
  applyWorkspaceCreateFailedEvent: (payload) => {
    workspaceCreateProgressStore.getState().clearWorkspaceCreateProgress(payload.workspaceId);
    removeWorkspace(payload.workspaceId);
    enqueueWorkspaceErrorNotice({
      title: "Failed to create workspace",
      message: payload.message,
    });
  },
  setWorkspacePullRequest: (workspaceId, pullRequest) => {
    gitProjectionStore.getState().setWorkspacePullRequest(workspaceId, pullRequest);
  },
  getSelectedOrganizationId: () => sessionStore.getState().selectedOrganizationId,
  workspaceExistsLocally: (workspaceId) => getWorkspaces().some((workspace) => workspace.id === workspaceId),
} satisfies WorkspaceEventDependencies;

/**
 * Starts workspace event handlers with default deps.
 */
export function startWorkspaceEventHandlers() {
  return createWorkspaceEventHandlers(DEFAULT_WORKSPACE_EVENT_DEPENDENCIES)();
}

/**
 * Creates one workspace event handler factory. Returns `start()` which
 * registers all workspace-family subscriptions and returns a teardown.
 */
export function createWorkspaceEventHandlers(dependencies: WorkspaceEventDependencies) {
  const resolvedDependencies = {
    ...DEFAULT_WORKSPACE_EVENT_DEPENDENCIES,
    ...dependencies,
  } satisfies WorkspaceEventDependencies;

  /** Starts workspace backend event listeners; returns one teardown function. */
  return function startWorkspaceEventHandlers() {
    const subscribe = resolvedDependencies.subscribe ?? subscribeDaemonEvent;
    const gitRefreshTimersByWorktreePath = new Map<string, ReturnType<typeof setTimeout>>();
    let workspaceSnapshotRefreshTimer: ReturnType<typeof setTimeout> | undefined;

    // A burst of invalidations becomes one load: the pending load starts after
    // all of them. A load still running when the next one starts is cancelled
    // by that load (latest request wins).
    const scheduleWorkspaceSnapshotRefresh = () => {
      if (workspaceSnapshotRefreshTimer) return;
      workspaceSnapshotRefreshTimer = setTimeout(() => {
        workspaceSnapshotRefreshTimer = undefined;
        void resolvedDependencies.refreshWorkspaceLists().catch((error) => {
          console.error("[backendEventStoreBindings] Failed to refresh the workspace lists after invalidation", error);
        });
      }, WORKSPACE_SNAPSHOT_REFRESH_DEBOUNCE_MS);
    };

    const scheduleGitRefresh = (workspaceWorktreePath: string) => {
      const normalizedPath = workspaceWorktreePath.trim();
      if (!normalizedPath) {
        return;
      }
      if (gitRefreshTimersByWorktreePath.has(normalizedPath)) {
        return;
      }

      const timeoutId = setTimeout(() => {
        gitRefreshTimersByWorktreePath.delete(normalizedPath);
        resolvedDependencies.incrementGitRefreshVersion(normalizedPath);
      }, GIT_REFRESH_COALESCE_MS);
      gitRefreshTimersByWorktreePath.set(normalizedPath, timeoutId);
    };

    const unsubscribeGitChanged = subscribe(
      "git.changed",
      ({ workspaceId, workspaceWorktreePath, affectsBranch = true, currentBranch }) => {
        scheduleGitRefresh(workspaceWorktreePath);

        if (affectsBranch) {
          const resolvedId =
            workspaceId ?? resolvedDependencies.resolveWorkspaceIdByWorktreePath?.(workspaceWorktreePath);
          if (resolvedId) {
            void resolvedDependencies.refreshWorkspaceCurrentBranch?.(resolvedId, currentBranch);
          }
        }
      },
    );
    let hasObservedConnectedState = false;
    let shouldRecoverWorkspaceViewsOnReconnect = false;
    const unsubscribeDaemonConnectionStatus = (
      resolvedDependencies.subscribeDaemonConnectionStatus ?? (() => () => {})
    )((status) => {
      if (status === "disconnected") {
        shouldRecoverWorkspaceViewsOnReconnect = true;
        return;
      }

      if (status !== "connected") {
        return;
      }

      if (!hasObservedConnectedState) {
        hasObservedConnectedState = true;
        return;
      }

      if (!shouldRecoverWorkspaceViewsOnReconnect) {
        return;
      }

      shouldRecoverWorkspaceViewsOnReconnect = false;

      void (async () => {
        try {
          await resolvedDependencies.refreshWorkspaceLists();

          const workspaceWorktreePaths = resolvedDependencies.listWorkspaceWorktreePaths?.() ?? [];
          for (const workspaceWorktreePath of workspaceWorktreePaths) {
            resolvedDependencies.incrementFileTreeRefreshVersion(workspaceWorktreePath, []);
            scheduleGitRefresh(workspaceWorktreePath);
          }
        } catch (error) {
          console.error("[backendEventStoreBindings] Failed to recover workspace views after daemon reconnect", error);
        }
      })();
    });
    const unsubscribeWorkspaceFilesChanged = subscribe(
      "workspace.files.changed",
      ({ workspaceWorktreePath, changedRelativePaths }) => {
        resolvedDependencies.incrementFileTreeRefreshVersion(workspaceWorktreePath, changedRelativePaths);
        scheduleGitRefresh(workspaceWorktreePath);
      },
    );
    const unsubscribeWorkspaceCreateStarted = subscribe("workspace.create.started", (payload) => {
      resolvedDependencies.applyWorkspaceCreateStartedEvent?.(payload);
    });
    const unsubscribeWorkspaceCreateProgress = subscribe("workspace.create.progress", (payload) => {
      resolvedDependencies.applyWorkspaceCreateProgressEvent?.(payload);
    });
    const unsubscribeWorkspaceCreateCompleted = subscribe("workspace.create.completed", (payload) => {
      resolvedDependencies.applyWorkspaceCreateCompletedEvent?.(payload);

      // Always reload the snapshot after completion so the desktop picks up
      // the authoritative API status (clears the provisioning spinner even
      // when the daemon PATCH event was dropped or arrived late).
      void resolvedDependencies.refreshWorkspaceLists().catch((error) => {
        console.error(
          "[backendEventStoreBindings] Failed to refresh the workspace lists after create completion",
          error,
        );
      });
    });
    const unsubscribeWorkspaceCreateFailed = subscribe("workspace.create.failed", (payload) => {
      resolvedDependencies.applyWorkspaceCreateFailedEvent?.(payload);
    });
    const unsubscribeWorkspacePullRequestUpdated = subscribe("workspace.pullRequest.updated", (payload) => {
      resolvedDependencies.setWorkspacePullRequest?.(payload.workspaceId, payload.pullRequest);
    });
    const unsubscribeWorkspaceSnapshotChanged = subscribe("workspace.snapshot.changed", (payload) => {
      const selectedOrganizationId = resolvedDependencies.getSelectedOrganizationId?.()?.trim();
      const payloadOrganizationId = payload.organizationId.trim();
      if (selectedOrganizationId && selectedOrganizationId !== payloadOrganizationId) {
        if (import.meta.env.DEV) {
          console.debug("[backendEventStoreBindings] workspace snapshot invalidation ignored due to org mismatch", {
            selectedOrganizationId,
            payloadOrganizationId,
            resource: payload.resource,
            change: payload.change,
            projectId: payload.projectId,
            workspaceId: payload.workspaceId,
          });
        }
        return;
      }

      // When the backend confirms a workspace was closed, skip the full reload
      // if that workspace is already absent from the local store. This avoids a
      // race where the snapshot refresh re-adds a workspace that was just
      // optimistically removed by the local close action.
      if (
        payload.change === "closed" &&
        payload.workspaceId &&
        !resolvedDependencies.workspaceExistsLocally?.(payload.workspaceId)
      ) {
        if (import.meta.env.DEV) {
          console.debug(
            "[backendEventStoreBindings] workspace snapshot reload skipped: workspace already closed locally",
            { workspaceId: payload.workspaceId },
          );
        }
        return;
      }

      if (import.meta.env.DEV) {
        console.debug("[backendEventStoreBindings] workspace snapshot invalidated", {
          organizationId: payload.organizationId,
          resource: payload.resource,
          change: payload.change,
          projectId: payload.projectId,
          workspaceId: payload.workspaceId,
        });
      }

      scheduleWorkspaceSnapshotRefresh();
    });
    const unsubscribeWorkspaceStateChanged = subscribe("workspace.state.changed", (_payload) => {
      if (import.meta.env.DEV) {
        console.debug("[backendEventStoreBindings] workspace state changed", _payload);
      }
      void resolvedDependencies.refreshWorkspaceLists().catch((error) => {
        console.error("[backendEventStoreBindings] Failed to refresh the workspace lists after state change", error);
      });
    });

    return () => {
      unsubscribeGitChanged();
      unsubscribeDaemonConnectionStatus();
      unsubscribeWorkspaceFilesChanged();
      unsubscribeWorkspaceCreateStarted();
      unsubscribeWorkspaceCreateProgress();
      unsubscribeWorkspaceCreateCompleted();
      unsubscribeWorkspaceCreateFailed();
      unsubscribeWorkspacePullRequestUpdated();
      unsubscribeWorkspaceSnapshotChanged();
      unsubscribeWorkspaceStateChanged();
      if (workspaceSnapshotRefreshTimer) {
        clearTimeout(workspaceSnapshotRefreshTimer);
      }
      for (const timeoutId of gitRefreshTimersByWorktreePath.values()) {
        clearTimeout(timeoutId);
      }
      gitRefreshTimersByWorktreePath.clear();
    };
  };
}
