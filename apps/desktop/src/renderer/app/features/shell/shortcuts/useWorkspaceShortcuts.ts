import type { SidePanes } from "@renderer/app/contracts/sidePanes";
import { fileTreeStore } from "@renderer/domains/files";
import { externalAppPreference, getPreference } from "@renderer/domains/preferences";
import {
  getNavigatorWorkspaceIds,
  getWorkspaces,
  openCreateWorkspace,
  workspaceStore,
} from "@renderer/domains/workspace";
import { getDesktopHostBridge } from "@renderer/transport/host/bridge";
import { ACTIONS } from "@renderer/transport/host/events";
import { SYSTEM_FILE_MANAGER_APP_ID } from "@shared/external-apps/externalApps";
import { useHotkey } from "@tanstack/react-hotkeys";
import { appHotkeys } from "../../../../shortcuts/appHotkeys";
import { toggleRightPanel } from "../sidePaneActions";
import { focusFileTree } from "./focusFileTree";

function getActiveWorkspace() {
  const { activeWorkspaceId } = workspaceStore.getState();
  return activeWorkspaceId ? getWorkspaces().find((workspace) => workspace.id === activeWorkspaceId) : undefined;
}

/** Selects the workspace before or after the active one in navigator order, wrapping around. */
function selectNeighbor(direction: 1 | -1): void {
  const orderedIds = getNavigatorWorkspaceIds();
  const { activeWorkspaceId, activateWorkspace } = workspaceStore.getState();
  const currentIndex = orderedIds.indexOf(activeWorkspaceId);
  const nextId = orderedIds[(currentIndex + direction + orderedIds.length) % orderedIds.length];
  if (nextId && nextId !== activeWorkspaceId) {
    activateWorkspace({ workspaceId: nextId });
  }
}

async function openInExternalApp(): Promise<void> {
  const workspaceWorktreePath = getActiveWorkspace()?.localPath;
  if (!workspaceWorktreePath) {
    return;
  }

  const { lastUsedId } = await getPreference(externalAppPreference);
  await getDesktopHostBridge().apps.openEntry({
    workspaceWorktreePath,
    appId: lastUsedId ?? SYSTEM_FILE_MANAGER_APP_ID,
  });
}

/**
 * Registers the workspace page's own shortcuts: panes, workspace switching and creation, file search.
 * A pane the window is too narrow for has no toggle, so its shortcuts do nothing.
 */
export function useWorkspaceShortcuts({ onToggleLeftPane, onToggleRightPane }: SidePanes): void {
  const openRightPanel = (open: () => void) => {
    if (onToggleRightPane) open();
  };

  useHotkey(appHotkeys["toggle-left-pane"], () => onToggleLeftPane?.());
  useHotkey(appHotkeys["activate-repo-pane"], () => onToggleLeftPane?.());
  useHotkey(appHotkeys["activate-files-pane"], () => openRightPanel(focusFileTree));
  useHotkey(appHotkeys["activate-changes-pane"], () => openRightPanel(() => toggleRightPanel("changes")));
  useHotkey(appHotkeys["activate-pr-pane"], () => openRightPanel(() => toggleRightPanel("pr")));
  useHotkey(appHotkeys["create-workspace"], () => openCreateWorkspace());
  useHotkey(appHotkeys["select-previous-workspace"], () => selectNeighbor(-1));
  useHotkey(appHotkeys["select-next-workspace"], () => selectNeighbor(1));
  useHotkey(appHotkeys["open-file-search"], () => {
    if (getActiveWorkspace()) {
      fileTreeStore.getState().requestFileSearch();
    }
  });

  useHotkey(appHotkeys[ACTIONS.WORKSPACE_OPEN_SELECTED_IN_EXTERNAL_APP], () => void openInExternalApp());
}
