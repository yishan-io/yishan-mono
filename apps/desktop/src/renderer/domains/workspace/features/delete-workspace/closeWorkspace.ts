import { i18n } from "@renderer/i18n";
import { showToast } from "@renderer/toast/toastStore";
import { daemonClient } from "@renderer/transport/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { getNavigatorWorkspaceIds } from "../../navigation/navigatorOrder";
import { resolveWorkspaceProjectId } from "../../project/workspaceProject";
import { refreshWorkspaceLists, removeWorkspace } from "../../queries/workspaceCache";
import { getWorkspace } from "../../queries/workspaceLookups";
import { workspaceStore } from "../../state/workspaceStore";

/** Moves the selection off a workspace to its navigator neighbour, the previous one first. */
function selectNeighbour(workspaceId: string): void {
  const { activeWorkspaceId, activateWorkspace, setSelection } = workspaceStore.getState();
  if (activeWorkspaceId !== workspaceId) return;
  const ids = getNavigatorWorkspaceIds();
  const index = ids.indexOf(workspaceId);
  const neighbour = index < 0 ? undefined : getWorkspace(ids[index - 1] ?? ids[index + 1]);
  if (neighbour) activateWorkspace({ workspaceId: neighbour.id, projectId: resolveWorkspaceProjectId(neighbour) });
  else setSelection({ workspaceId: "" });
}

/**
 * Closes one workspace or local folder. It leaves the list at once; the daemon
 * reports a failed cleanup with an event. A refused close shows a toast and
 * lists the workspace again.
 */
export function closeWorkspace(workspaceId: string, options?: { removeBranch?: boolean }): void {
  const workspace = getWorkspace(workspaceId);
  if (!workspace) return;

  // Select first, so the cleanup that follows the removal sees the new selection.
  selectNeighbour(workspaceId);
  removeWorkspace(workspaceId);

  daemonClient
    .call("workspace.close", {
      workspaceId,
      removeBranch: options?.removeBranch ?? false,
      forceWorktree: true,
      forceBranch: true,
    })
    .catch(async (error) => {
      console.error("Failed to close workspace", error);
      showToast({
        severity: "error",
        title: i18n.t("workspace.notice.closeFailed"),
        message: i18n.t("workspace.notice.namedNotClosed", { name: workspace.name, error: getErrorMessage(error) }),
      });
      await refreshWorkspaceLists();
    })
    .catch((error) => console.error("Failed to reload workspaces", error));
}
