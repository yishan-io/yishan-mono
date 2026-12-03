import { i18n } from "@renderer/i18n";
import { showToast } from "@renderer/toast/toastStore";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { workspaceName } from "../display/workspaceDisplayNames";
import { getProject } from "../state/projectLookups";

import { sessionStore } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { isFolderWorkspace } from "../project/localFolder";
import { getWorkspace } from "../state/workspaceLookups";
import { deleteLocalFolder } from "./localFolderCommands";
import { selectAfterClose } from "./selectAfterClose";
import { removeWorkspace } from "./workspaceCaches";

function notifyCloseFailure(name: string, error: unknown): void {
  console.error("Failed to close workspace", error);
  showToast({
    severity: "error",
    title: i18n.t("workspace.notice.closeFailed"),
    message: i18n.t("workspace.notice.namedNotClosed", { name, error: getErrorMessage(error) }),
  });
}

/**
 * Closes one workspace. It leaves the list at once; the daemon accepts the close
 * and reports a failed cleanup with an event. A local folder leaves the list
 * once the daemon has deleted its row. A refused close shows a toast.
 */
export function closeWorkspace(workspaceId: string, options?: { removeBranch?: boolean }): void {
  const workspace = getWorkspace(workspaceId);
  if (!workspace) return;
  const name = workspaceName(workspace);

  // A folder has no worktree: closing it like one would leave a closed row that
  // comes back with the next refresh and blocks adding the path again.
  if (isFolderWorkspace(workspace)) {
    deleteLocalFolder(workspaceId).catch((error) => notifyCloseFailure(name, error));
    return;
  }

  selectAfterClose(workspaceId);
  removeWorkspace(workspaceId);

  daemonClient
    .call("workspace.close", {
      workspaceId,
      organizationId:
        workspace.organizationId?.trim() || sessionStore.getState().selectedOrganizationId?.trim() || undefined,
      projectId: workspace.projectId,
      branch: workspace.branch ?? "",
      removeBranch: options?.removeBranch ?? false,
      forceWorktree: true,
      forceBranch: true,
      postHook: getProject(workspace.projectId)?.postScript?.trim() ?? "",
    })
    .catch((error) => notifyCloseFailure(name, error));
}
