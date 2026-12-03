import { sessionStore } from "@renderer/domains/session";
import { i18n } from "@renderer/i18n";
import { showToast } from "@renderer/toast/toastStore";
import { daemonClient } from "@renderer/transport/daemon";
import { type DaemonEventPayload, subscribeDaemonEvent } from "@renderer/transport/daemon/events";
import { notifyLifecycleScriptWarnings } from "../commands/lifecycleWarnings";
import { removeWorkspace } from "../commands/workspaceCaches";
import { refreshWorkspaceLists } from "../queries/workspaceListRefresh";
import { workspaceCreateProgressStore } from "../state/workspaceCreateProgressStore";
import { getWorkspace } from "../state/workspaceLookups";

const LIST_REFRESH_DELAY_MS = 300;

function refreshLists(reason: string): void {
  void refreshWorkspaceLists().catch((error) => {
    console.error(`Failed to refresh the workspace lists after ${reason}`, error);
  });
}

/**
 * Follows the daemon's workspace events: shows the progress of workspaces being
 * created, and refetches the lists when they change or the daemon reconnects.
 * Git, file tree and task-run reactions live in their own Domains.
 */
export function startWorkspaceEventHandlers(): () => void {
  const stops = [
    subscribeDaemonEvent("workspace.create.started", ({ workspaceId }) => {
      workspaceCreateProgressStore.getState().startWorkspaceCreateProgress(workspaceId);
    }),
    subscribeDaemonEvent("workspace.create.progress", (payload) => {
      workspaceCreateProgressStore.getState().applyWorkspaceCreateProgressEvent(payload);
    }),
    subscribeDaemonEvent("workspace.create.completed", ({ workspaceId, lifecycleScriptWarnings }) => {
      workspaceCreateProgressStore.getState().clearWorkspaceCreateProgress(workspaceId);
      notifyLifecycleScriptWarnings(getWorkspace(workspaceId)?.name ?? "", lifecycleScriptWarnings);
      refreshLists("a workspace was created");
    }),
    subscribeDaemonEvent("workspace.create.failed", ({ workspaceId, message }) => {
      workspaceCreateProgressStore.getState().clearWorkspaceCreateProgress(workspaceId);
      removeWorkspace(workspaceId);
      showToast({ severity: "error", title: i18n.t("workspace.notice.createFailed"), message });
    }),
    subscribeDaemonEvent("workspace.cleanup.failed", notifyCleanupFailed),
    subscribeDaemonEvent("workspace.cleanup.processesLeft", notifyProcessesLeft),
    subscribeDaemonEvent("workspace.state.changed", () => refreshLists("a workspace changed state")),
    refreshOnSnapshotChange(),
    refreshOnReconnect(),
  ];
  return () => {
    for (const stop of stops) stop();
  };
}

function notifyCleanupFailed({
  workspaceName,
  message,
  willRetry,
}: DaemonEventPayload<"workspace.cleanup.failed">): void {
  const key = willRetry ? "workspace.notice.cleanupWillRetry" : "workspace.notice.cleanupBranchLeft";
  showToast({
    severity: "error",
    title: i18n.t("workspace.notice.cleanupFailed"),
    message: i18n.t(key, { name: workspaceName, error: message }),
  });
}

function notifyProcessesLeft({ workspaceName, errors }: DaemonEventPayload<"workspace.cleanup.processesLeft">): void {
  showToast({
    severity: "error",
    title: i18n.t("workspace.notice.processesLeft"),
    message: i18n.t("workspace.notice.processesLeftDetail", {
      name: workspaceName,
      total: errors.length,
      details: errors.join("; "),
    }),
  });
}

/** A burst of snapshot changes becomes one refresh, which starts after all of them. */
function refreshOnSnapshotChange(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = subscribeDaemonEvent("workspace.snapshot.changed", (payload) => {
    if (timer || !affectsShownLists(payload)) return;
    timer = setTimeout(() => {
      timer = undefined;
      refreshLists("they changed on the daemon");
    }, LIST_REFRESH_DELAY_MS);
  });

  return () => {
    stop();
    clearTimeout(timer);
  };
}

function affectsShownLists({
  organizationId,
  change,
  workspaceId,
}: DaemonEventPayload<"workspace.snapshot.changed">): boolean {
  const { selectedOrganizationId } = sessionStore.getState();
  if (selectedOrganizationId && selectedOrganizationId !== organizationId) return false;
  // A workspace closed here is already gone; a refresh now could bring it back.
  return !(change === "closed" && workspaceId && !getWorkspace(workspaceId));
}

function refreshOnReconnect(): () => void {
  let wasConnected = false;
  let isLost = false;
  return daemonClient.subscribeConnectionStatus((status) => {
    if (status === "disconnected") isLost = wasConnected;
    if (status !== "connected") return;
    if (isLost) refreshLists("the daemon reconnected");
    wasConnected = true;
    isLost = false;
  });
}
