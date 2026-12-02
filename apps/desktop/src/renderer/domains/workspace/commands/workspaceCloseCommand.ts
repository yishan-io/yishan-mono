import { i18n } from "@renderer/i18n";
import { showToast } from "@renderer/toast/toastStore";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { workspaceName } from "../naming";
import { getProjects } from "../state/projectLookups";

import { sessionStore } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { isFolderWorkspace } from "../local-folder/localFolder";
import { getWorkspace } from "../state/workspaceLookups";
import { workspaceSelectionStore } from "../state/workspaceSelectionStore";
import { deleteLocalFolder } from "./localFolderCommands";
import { selectAfterClose } from "./selectAfterClose";
import { removeWorkspace } from "./workspaceCaches";

function formatWorkspaceCloseError(error: unknown): string {
  const message = getErrorMessage(error);
  const daemonPrefixMatch = message.match(/^daemon RPC error -?\d+:\s*(.*)$/s);
  return daemonPrefixMatch?.[1]?.trim() || message;
}

function notifyWorkspaceCloseFailure(input: { workspaceName?: string; error: unknown }): void {
  const workspaceName = input.workspaceName?.trim();
  const error = formatWorkspaceCloseError(input.error);

  showToast({
    severity: "error",
    title: i18n.t("workspace.notice.closeFailed"),
    message: workspaceName
      ? i18n.t("workspace.notice.namedNotClosed", { name: workspaceName, error })
      : i18n.t("workspace.notice.notClosed", { error }),
  });
}

/** Runs backend workspace-close cleanup without blocking UI state updates. */
async function removeWorkspaceInBackground(input: {
  workspaceId: string;
  workspaceName: string;
  organizationId?: string;
  projectId?: string;
  branch?: string;
  removeBranch?: boolean;
  postHook?: string;
}): Promise<void> {
  const closed = await daemonClient.call("workspace.close", {
    workspaceId: input.workspaceId,
    organizationId: input.organizationId,
    projectId: input.projectId,
    branch: input.branch,
    removeBranch: input.removeBranch ?? false,
    forceWorktree: true,
    forceBranch: true,
    postHook: input.postHook ?? "",
  });

  if (closed.terminalCleanupErrors && closed.terminalCleanupErrors.length > 0) {
    const details = closed.terminalCleanupErrors.join("; ");
    showToast({
      severity: "error",
      title: i18n.t("workspace.notice.processesLeft"),
      message: i18n.t("workspace.notice.processesLeftDetail", {
        name: input.workspaceName,
        total: closed.terminalCleanupErrors.length,
        details,
      }),
    });
  }
}

/** Closes one workspace immediately in UI and schedules backend cleanup asynchronously. */
export async function closeWorkspace(workspaceId: string, options?: { removeBranch?: boolean }): Promise<void> {
  const workspace = getWorkspace(workspaceId);

  if (!workspace) {
    return;
  }

  // Folder workspaces are daemon-owned rows, not backend-managed worktrees:
  // closing one must delete the local folder row on the daemon rather than run
  // the workspace close path (which would flip its status to 'closed' and leave
  // a zombie row that resurrects on the next snapshot and blocks re-adding the
  // path). Route the selected-folder close (Cmd+W or menu) through the delete
  // path so the folder + its tabs are removed cleanly.
  if (isFolderWorkspace(workspace)) {
    void deleteLocalFolder(workspaceId).catch((error) => {
      console.error("Failed to delete local folder workspace", error);
      notifyWorkspaceCloseFailure({
        workspaceName: workspaceName(workspace),
        error,
      });
    });
    return;
  }

  const projectId = workspace.projectId;
  const project = getProjects().find((item) => item.id === projectId);

  selectAfterClose(workspaceId);
  removeWorkspace(workspaceId);

  void removeWorkspaceInBackground({
    workspaceId,
    workspaceName: workspaceName(workspace),
    organizationId:
      workspace.organizationId?.trim() || sessionStore.getState().selectedOrganizationId?.trim() || undefined,
    projectId,
    branch: workspace.branch ?? "",
    removeBranch: options?.removeBranch,
    postHook: project?.postScript?.trim() || undefined,
  }).catch((error) => {
    console.error("Failed to close backend workspace", error);
    notifyWorkspaceCloseFailure({
      workspaceName: workspaceName(workspace),
      error,
    });
  });
}
