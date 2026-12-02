import { fileTreeStore } from "@renderer/domains/files";
import { getWorkspaces, isWorkspaceListLoaded, workspaceSelectionStore } from "@renderer/domains/workspace";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { layoutStore } from "../state/layoutStore";
import { tabStore } from "../tabs/state/tabStore";

/**
 * Keeps the shell's per-workspace state in line with the loaded workspace
 * list: the tabs and right-pane state of workspaces that are gone are
 * dropped, and the tab shown for the active workspace is resolved again.
 * Nothing runs until the list is loaded, so tabs restored at start survive
 * until the first load. It starts after the workspace list sync, which moves
 * the selection off a closed workspace first.
 */
export function startWorkspaceTabSync(): () => void {
  // A list already loaded is the baseline; at app start nothing is loaded yet.
  let previous = isWorkspaceListLoaded() ? getWorkspaces() : undefined;
  return rendererQueryClient.getQueryCache().subscribe(() => {
    if (!isWorkspaceListLoaded()) return;
    const workspaces = getWorkspaces();
    if (workspaces === previous) return;
    const nextIds = workspaces.map((workspace) => workspace.id);
    const removedIds = (previous ?? []).map((workspace) => workspace.id).filter((id) => !nextIds.includes(id));
    previous = workspaces;

    const activeWorkspaceId = workspaceSelectionStore.getState().activeWorkspaceId;
    tabStore.getState().retainWorkspaceTabs(nextIds, activeWorkspaceId);
    tabStore.getState().resolveTabForWorkspace(activeWorkspaceId);
    for (const workspaceId of removedIds) layoutStore.getState().removeRightPaneStateForWorkspace(workspaceId);
  });
}

/** A folder selected in the file tree (from anywhere) shows the files panel of the active workspace's right pane. */
export function startFileTreeRevealSync(): () => void {
  return fileTreeStore.subscribe((state, previous) => {
    if (state.selectFolderInFileTreeRequestId === previous.selectFolderInFileTreeRequestId) return;
    const workspaceId = workspaceSelectionStore.getState().activeWorkspaceId;
    layoutStore.getState().setIsRightPaneHidden(workspaceId, false);
    layoutStore.getState().setRightPaneTab(workspaceId, "files");
  });
}
