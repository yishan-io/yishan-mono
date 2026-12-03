import { resolveWorkspaceAfterClose } from "../navigation/closeSelection";
import { getNavigatorWorkspaceIds } from "../navigation/navigatorOrder";
import { resolveWorkspaceProjectId } from "../project/workspaceProject";
import { getWorkspaces } from "../queries/workspaceLookups";
import { workspaceStore } from "../state/workspaceStore";

/**
 * Moves the selection off a workspace about to be removed, to its navigator
 * neighbour (or to none). Call it before removing the workspace from the
 * cache, so the cleanup that follows the removal sees the new selection.
 */
export function selectAfterClose(workspaceId: string): void {
  if (workspaceStore.getState().activeWorkspaceId !== workspaceId) return;
  const replacement = resolveWorkspaceAfterClose({
    closingWorkspaceId: workspaceId,
    orderedWorkspaceIds: getNavigatorWorkspaceIds(),
    preCloseWorkspaces: getWorkspaces(),
  });

  if (replacement) {
    workspaceStore
      .getState()
      .activateWorkspace({ workspaceId: replacement.id, projectId: resolveWorkspaceProjectId(replacement) });
  } else {
    workspaceStore.getState().setSelection({ workspaceId: "" });
  }
}
