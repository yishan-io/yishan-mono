import { getWorkspaces, isFolderWorkspace, workspaceSelectionStore } from "@renderer/domains/workspace";
import { layoutStore, selectIsRightPaneHidden, selectRightPaneTab } from "../../state/layoutStore";

/** Toggles left workspace pane manual visibility state. */
export function toggleLeftPaneVisibility() {
  layoutStore.getState().setIsLeftPaneManuallyHidden(!layoutStore.getState().isLeftPaneManuallyHidden);
}

/** Toggles right workspace pane manual visibility state for the selected workspace. */
export function toggleRightPaneVisibility() {
  const workspaceId = workspaceSelectionStore.getState().activeWorkspaceId;
  const isHidden = selectIsRightPaneHidden(layoutStore.getState(), workspaceId);
  layoutStore.getState().setIsRightPaneHidden(workspaceId, !isHidden);
}

/** Shows the right pane of the selected workspace. */
export function showRightPane() {
  layoutStore.getState().setIsRightPaneHidden(workspaceSelectionStore.getState().activeWorkspaceId, false);
}

/** Toggles a workspace pane: opens and switches to it, or collapses if already active. */
export function activateWorkspacePane(pane: string) {
  if (pane === "repo") {
    toggleLeftPaneVisibility();
    return;
  }

  const workspaceId = workspaceSelectionStore.getState().activeWorkspaceId;
  // Folder workspaces have no git state: never open git tabs for them.
  const workspace = getWorkspaces().find((item) => item.id === workspaceId);
  if ((pane === "changes" || pane === "pr") && isFolderWorkspace(workspace)) {
    return;
  }

  const currentTab = selectRightPaneTab(layoutStore.getState(), workspaceId);
  const isHidden = selectIsRightPaneHidden(layoutStore.getState(), workspaceId);

  if (!isHidden && currentTab === pane) {
    layoutStore.getState().setIsRightPaneHidden(workspaceId, true);
  } else {
    layoutStore.getState().setIsRightPaneHidden(workspaceId, false);
    layoutStore.getState().setRightPaneTab(workspaceId, pane);
  }
}

/** Focuses the repo file-tree area after making the files pane visible. */
export function focusWorkspaceFileTree() {
  activateWorkspacePane("files");

  if (typeof document === "undefined") {
    return;
  }

  const focusFileTreeArea = () => {
    if (typeof document === "undefined") {
      return false;
    }

    const fileTreeArea = document.querySelector<HTMLElement>('[data-testid="repo-file-tree-area"]');
    if (!fileTreeArea) {
      return false;
    }

    const activeTreeItem = fileTreeArea.querySelector<HTMLElement>('[role="treeitem"][tabindex="0"]');
    if (activeTreeItem) {
      activeTreeItem.focus();
      return true;
    }

    fileTreeArea.focus();
    return true;
  };

  focusFileTreeArea();
  requestAnimationFrame(() => {
    focusFileTreeArea();
  });

  setTimeout(() => {
    focusFileTreeArea();
  }, 16);
}
