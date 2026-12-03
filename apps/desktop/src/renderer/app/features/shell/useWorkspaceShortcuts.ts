import { fileTreeStore } from "@renderer/domains/files";
import {
  getLastUsedExternalAppId,
  getNavigatorWorkspaceIds,
  getWorkspaces,
  openCreateWorkspaceDialog,
  workspaceSelectionStore,
} from "@renderer/domains/workspace";
import { getDesktopHostBridge } from "@renderer/transport/host/bridge";
import { ACTIONS } from "@shared/contracts/actions";
import { SYSTEM_FILE_MANAGER_APP_ID } from "@shared/contracts/externalApps";
import { useHotkey } from "@tanstack/react-hotkeys";
import { appHotkeys } from "../../../shortcuts/appHotkeys";
import { focusFileTree, toggleLeftPane, togglePane } from "./sidePanes";

function getActiveWorkspace() {
  const { activeWorkspaceId } = workspaceSelectionStore.getState();
  return activeWorkspaceId ? getWorkspaces().find((workspace) => workspace.id === activeWorkspaceId) : undefined;
}

/** Selects the workspace before or after the active one in navigator order, wrapping around. */
function selectNeighbor(direction: 1 | -1): void {
  const orderedIds = getNavigatorWorkspaceIds();
  const { activeWorkspaceId, activateWorkspace } = workspaceSelectionStore.getState();
  const currentIndex = orderedIds.indexOf(activeWorkspaceId);
  const nextId = orderedIds[(currentIndex + direction + orderedIds.length) % orderedIds.length];
  if (nextId && nextId !== activeWorkspaceId) {
    activateWorkspace({ workspaceId: nextId });
  }
}

function openInExternalApp(): void {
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
  useHotkey(appHotkeys["toggle-left-pane"], toggleLeftPane);
  useHotkey(appHotkeys["activate-repo-pane"], () => togglePane("repo"));
  useHotkey(appHotkeys["activate-files-pane"], focusFileTree);
  useHotkey(appHotkeys["activate-changes-pane"], () => togglePane("changes"));
  useHotkey(appHotkeys["activate-pr-pane"], () => togglePane("pr"));
  useHotkey(appHotkeys["create-workspace"], () => openCreateWorkspaceDialog());
  useHotkey(appHotkeys["select-previous-workspace"], () => selectNeighbor(-1));
  useHotkey(appHotkeys["select-next-workspace"], () => selectNeighbor(1));
  useHotkey(appHotkeys["open-file-search"], () => {
    if (getActiveWorkspace()) {
      fileTreeStore.getState().requestFileSearch();
    }
  });

  useHotkey(appHotkeys[ACTIONS.WORKSPACE_OPEN_SELECTED_IN_EXTERNAL_APP], openInExternalApp);
}
