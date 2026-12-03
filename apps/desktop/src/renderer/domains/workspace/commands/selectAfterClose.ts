import { resolveWorkspaceAfterClose } from "../navigation/closeSelection";
import { resolveWorkspaceProjectId } from "../project/workspaceProject";
import { getWorkspaces } from "../state/workspaceLookups";
import { getNavigatorWorkspaceIds } from "../state/workspaceOrder";
import { workspaceSelectionStore } from "../state/workspaceSelectionStore";

/**
 * Moves the selection off a workspace about to be removed, to its navigator
 * neighbour (or to none). Call it before removing the workspace from the
 * cache, so the cleanup that follows the removal sees the new selection.
 */
export function selectAfterClose(workspaceId: string): void {
  if (workspaceSelectionStore.getState().activeWorkspaceId !== workspaceId) return;
  const replacement = resolveWorkspaceAfterClose({
    closingWorkspaceId: workspaceId,
    orderedWorkspaceIds: getNavigatorWorkspaceIds(),
    preCloseWorkspaces: getWorkspaces(),
  });

  if (replacement) {
    workspaceSelectionStore
      .getState()
      .activateWorkspace({ workspaceId: replacement.id, projectId: resolveWorkspaceProjectId(replacement) });
  } else {
    workspaceSelectionStore.getState().setActiveWorkspaceId("");
  }
}
