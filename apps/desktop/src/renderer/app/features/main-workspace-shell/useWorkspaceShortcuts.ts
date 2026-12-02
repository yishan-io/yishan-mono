import { fileTreeStore } from "@renderer/domains/files";
import {
  getLastUsedExternalAppId,
  getNavigatorWorkspaceIds,
  getWorkspaces,
  openCreateWorkspaceDialog,
  workspaceSelectionStore,
} from "@renderer/domains/workspace";
import { getDesktopHostBridge } from "@renderer/transport/host/hostBridge";
import { ACTIONS } from "@shared/contracts/actions";
import { SYSTEM_FILE_MANAGER_APP_ID } from "@shared/contracts/externalApps";
import { useHotkey } from "@tanstack/react-hotkeys";
import { appHotkeys } from "../../../shortcuts/appHotkeys";
import { activateWorkspacePane, focusWorkspaceFileTree, toggleLeftPaneVisibility } from "../../commands/paneCommands";

function getActiveWorkspace() {
  const { activeWorkspaceId } = workspaceSelectionStore.getState();
  return activeWorkspaceId ? getWorkspaces().find((workspace) => workspace.id === activeWorkspaceId) : undefined;
}

/** Selects the workspace before or after the active one in navigator order, wrapping around. */
function selectAdjacentWorkspace(direction: 1 | -1): void {
  const orderedIds = getNavigatorWorkspaceIds();
  const { activeWorkspaceId, activateWorkspace } = workspaceSelectionStore.getState();
  const currentIndex = orderedIds.indexOf(activeWorkspaceId);
  const nextId = orderedIds[(currentIndex + direction + orderedIds.length) % orderedIds.length];
  if (nextId && nextId !== activeWorkspaceId) {
    activateWorkspace({ workspaceId: nextId });
  }
}

function openActiveWorkspaceInExternalApp(): void {
  const workspaceWorktreePath = getActiveWorkspace()?.localPath;
  if (!workspaceWorktreePath) {
    return;
  }

  void getDesktopHostBridge().apps.openEntry({
    workspaceWorktreePath,
    appId: getLastUsedExternalAppId() ?? SYSTEM_FILE_MANAGER_APP_ID,
  });
}

/** Registers the workspace page's own shortcuts: panes, workspace switching and creation, file search. */
export function useWorkspaceShortcuts(): void {
  useHotkey(appHotkeys["toggle-left-pane"], toggleLeftPaneVisibility);
  useHotkey(appHotkeys["activate-repo-pane"], () => activateWorkspacePane("repo"));
  useHotkey(appHotkeys["activate-files-pane"], focusWorkspaceFileTree);
  useHotkey(appHotkeys["activate-changes-pane"], () => activateWorkspacePane("changes"));
  useHotkey(appHotkeys["activate-pr-pane"], () => activateWorkspacePane("pr"));
  useHotkey(appHotkeys["create-workspace"], () => openCreateWorkspaceDialog());
  useHotkey(appHotkeys["select-previous-workspace"], () => selectAdjacentWorkspace(-1));
  useHotkey(appHotkeys["select-next-workspace"], () => selectAdjacentWorkspace(1));
  useHotkey(appHotkeys["open-file-search"], () => {
    if (getActiveWorkspace()) {
      fileTreeStore.getState().requestFileSearch();
    }
  });

  useHotkey(appHotkeys[ACTIONS.WORKSPACE_OPEN_SELECTED_IN_EXTERNAL_APP], openActiveWorkspaceInExternalApp);
}
