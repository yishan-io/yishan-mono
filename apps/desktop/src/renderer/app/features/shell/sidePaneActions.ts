import { getWorkspaces, workspaceStore } from "@renderer/domains/workspace";
import { layoutStore, selectRightPaneHidden, selectRightPaneTab } from "../../state/layoutStore";

/** Hides or shows the left pane. */
export function toggleLeftPane() {
  const { leftPaneHidden, setLeftPaneHidden } = layoutStore.getState();
  setLeftPaneHidden(!leftPaneHidden);
}

/** Shows the left pane. */
export function showLeftPane() {
  layoutStore.getState().setLeftPaneHidden(false);
}

/** Hides or shows the right pane of the selected workspace. */
export function toggleRightPane() {
  const workspaceId = workspaceStore.getState().activeWorkspaceId;
  const isHidden = selectRightPaneHidden(layoutStore.getState(), workspaceId);
  layoutStore.getState().setRightPaneHidden(workspaceId, !isHidden);
}

/** Shows the right pane of the selected workspace. */
export function showRightPane() {
  const { activeWorkspaceId } = workspaceStore.getState();
  layoutStore.getState().setRightPaneHidden(activeWorkspaceId, false);
}

/** Opens the right pane on one panel, or hides it when that panel is already open. */
export function toggleRightPanel(pane: string) {
  const workspaceId = workspaceStore.getState().activeWorkspaceId;
  // A folder project's workspace has no git state: never open git tabs for it.
  const workspace = getWorkspaces().find((item) => item.id === workspaceId);
  if ((pane === "changes" || pane === "pr") && workspace?.nonGit) {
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
