import { rendererQueryClient } from "@renderer/queryClient";
import { syncTabStoreWithWorkspace } from "../commands/workspaceTabSync";
import { workspaceCreateProgressStore } from "../state/workspaceCreateProgressStore";
import { getWorkspaces, isWorkspaceListLoaded } from "../state/workspaceLookups";
import type { WorkspaceItem } from "../workspaceTypes";

/**
 * Follows the loaded workspace list, whatever changed it (a snapshot load, a
 * close, a deletion, a daemon event): the tabs and agent sessions of
 * workspaces that are gone are cleaned up, and the create progress of
 * workspaces that are now ready is cleared. Nothing runs until the list is
 * loaded, so tabs restored at start survive until the first load.
 */
export function startWorkspaceListSync(): () => void {
  // A list already loaded is the baseline; at app start nothing is loaded yet.
  let previous: WorkspaceItem[] | undefined = isWorkspaceListLoaded() ? getWorkspaces() : undefined;
  return rendererQueryClient.getQueryCache().subscribe(() => {
    if (!isWorkspaceListLoaded()) return;
    const workspaces = getWorkspaces();
    if (workspaces === previous) return;
    const removedFrom = previous ?? [];
    previous = workspaces;
    workspaceCreateProgressStore.getState().reconcileHydratedWorkspaceCreateProgress(workspaces);
    void syncTabStoreWithWorkspace(removedFrom);
  });
}
