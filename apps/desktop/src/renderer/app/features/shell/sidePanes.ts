import { getWorkspaces, isFolderWorkspace, workspaceSelectionStore } from "@renderer/domains/workspace";
import { layoutStore, selectRightPaneHidden, selectRightPaneTab } from "../../state/layoutStore";

/** Hides or shows the left pane. */
export function toggleLeftPane() {
  layoutStore.getState().setLeftPaneHidden(!layoutStore.getState().leftPaneHidden);
}

/** Hides or shows the right pane of the selected workspace. */
export function toggleRightPane() {
  const workspaceId = workspaceSelectionStore.getState().activeWorkspaceId;
  const isHidden = selectRightPaneHidden(layoutStore.getState(), workspaceId);
  layoutStore.getState().setRightPaneHidden(workspaceId, !isHidden);
}

/** Shows the right pane of the selected workspace. */
export function showRightPane() {
  layoutStore.getState().setRightPaneHidden(workspaceSelectionStore.getState().activeWorkspaceId, false);
}

/** Opens the right pane on one panel, or hides it when that panel is already open. */
export function toggleRightPanel(pane: string) {
  const workspaceId = workspaceSelectionStore.getState().activeWorkspaceId;
  // Folder workspaces have no git state: never open git tabs for them.
  const workspace = getWorkspaces().find((item) => item.id === workspaceId);
  if ((pane === "changes" || pane === "pr") && isFolderWorkspace(workspace)) {
    return;
  }

  const currentTab = selectRightPaneTab(layoutStore.getState(), workspaceId);
  const isHidden = selectRightPaneHidden(layoutStore.getState(), workspaceId);

  if (!isHidden && currentTab === pane) {
    layoutStore.getState().setRightPaneHidden(workspaceId, true);
  } else {
    layoutStore.getState().setRightPaneHidden(workspaceId, false);
    layoutStore.getState().setRightPaneTab(workspaceId, pane);
  }
}

/** Focuses the repo file-tree area after making the files pane visible. */
export function focusFileTree() {
  toggleRightPanel("files");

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
