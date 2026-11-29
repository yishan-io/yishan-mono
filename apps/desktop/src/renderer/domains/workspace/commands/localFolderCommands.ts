import { incrementFileTreeRefreshVersion } from "@renderer/domains/files";
import { getQueryScope } from "@renderer/domains/session";
import { workbenchNavigationStore } from "@renderer/domains/workbench";
import { activateWorkspace } from "@renderer/domains/workbench";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { LOCAL_FOLDER_PROJECT_ID } from "@shared/workspace/localFolderProjectId";
import { syncTabStoreWithWorkspace } from "../../../domains/workspace/commands/workspaceTabSync";
import { workspaceStore } from "../../../domains/workspace/state/workspaceStore";
import { getWorkspaceRpc } from "../daemon/daemonWorkspaceClient";
import { toFolderWorkspaceItem } from "../local-folder/folderWorkspaceItems";
import { isFolderWorkspace } from "../local-folder/localFolder";
import type { DaemonLocalFolder } from "../local-folder/snapshotTypes";
import { getWorkspaces } from "../state/workspaceLookups";
import { removeWorkspace, updateLocalFolders } from "./workspaceCaches";
import { resolveWorkspaceAfterClose } from "./workspaceCloseSelection";
import { buildWorkspaceOpenProjectEntries, openWorkspaceEntries } from "./workspaceWarmupCommand";

/**
 * Adds a daemon-created non-git local folder to the cached folders and opens
 * it like an imported primary workspace. Folders are org-independent.
 */
export async function applyLocalFolderImport(folder: DaemonLocalFolder): Promise<void> {
  if (!folder?.id) {
    throw new Error("Daemon local folder response is empty");
  }

  const item = toFolderWorkspaceItem(folder, getQueryScope().daemonId);
  updateLocalFolders((draft) => {
    const index = draft.findIndex((workspace) => workspace.id === item.id);
    if (index >= 0) draft[index] = item;
    else draft.push(item);
  });

  // This pure entry construction is the only synchronous work before the
  // awaited workspace.openProject request below.
  const folderWorkspace = getWorkspaces().find((workspace) => workspace.id === folder.id);
  const openEntries = buildWorkspaceOpenProjectEntries(folderWorkspace ? [folderWorkspace] : [], "");
  await openWorkspaceEntries(openEntries);
  for (const entry of openEntries) {
    incrementFileTreeRefreshVersion(entry.worktreePath, []);
  }
  activateWorkspace({ workspaceId: folder.id, projectId: LOCAL_FOLDER_PROJECT_ID });
}

/**
 * Restores the previously selected workspace when it was a local folder that
 * still exists after a snapshot load. The snapshot selection only considers
 * project workspaces, so it would otherwise move off the folder.
 */
export function restoreFolderSelectionIfNeeded(
  previousWorkspaces: Array<{ id: string; projectId?: string; kind?: string }>,
  previousSelectedWorkspaceId: string,
): void {
  const previousSelected = previousWorkspaces.find((w) => w.id === previousSelectedWorkspaceId);
  if (previousSelectedWorkspaceId && isFolderWorkspace(previousSelected)) {
    if (getWorkspaces().some((w) => w.id === previousSelectedWorkspaceId)) {
      activateWorkspace({ workspaceId: previousSelectedWorkspaceId, projectId: LOCAL_FOLDER_PROJECT_ID });
    }
  }
}

/** Lists the daemon's local folder workspaces, scoped to `organizationId` when given. */
export async function listLocalFolders(organizationId?: string): Promise<DaemonLocalFolder[]> {
  const workspaceRpc = await getWorkspaceRpc();
  return await workspaceRpc.listLocalFolders(organizationId);
}

/**
 * Lists the folders of `organizationId` after assigning it every legacy folder
 * that has no organization yet (folders created before they were org-scoped).
 */
export async function adoptAndListLocalFolders(organizationId: string): Promise<DaemonLocalFolder[]> {
  const workspaceRpc = await getWorkspaceRpc();
  await workspaceRpc.adoptLocalFolders(organizationId);
  return await workspaceRpc.listLocalFolders(organizationId);
}

/** Deletes one local folder workspace on the daemon, then removes it from store state. */
export async function deleteLocalFolder(id: string): Promise<void> {
  const folderId = id.trim();
  if (!folderId) {
    return;
  }

  const previousWorkspaces = [...getWorkspaces()];
  try {
    const workspaceRpc = await getWorkspaceRpc();
    await workspaceRpc.deleteLocalFolder({ id: folderId });
  } catch (error) {
    console.error("Failed to delete local folder", error);
    throw new Error(getErrorMessage(error));
  }

  const currentWorkspaces = [...getWorkspaces()];
  const orderedWorkspaceIds = [...workspaceStore.getState().orderedWorkspaceIds];
  const activeWorkspaceId = workbenchNavigationStore.getState().activeWorkspaceId;
  removeWorkspace(folderId);

  if (activeWorkspaceId === folderId) {
    const replacementWorkspace = resolveWorkspaceAfterClose({
      closingWorkspaceId: folderId,
      orderedWorkspaceIds,
      preCloseWorkspaces: currentWorkspaces,
    });
    if (replacementWorkspace) {
      activateWorkspace({
        workspaceId: replacementWorkspace.id,
        projectId: replacementWorkspace.projectId ?? replacementWorkspace.repoId,
      });
    } else {
      workbenchNavigationStore.getState().setActiveWorkspaceId("");
    }
  }

  await syncTabStoreWithWorkspace(previousWorkspaces);
}
