import { fileTreeStore } from "@renderer/domains/files";
import { getQueryScope } from "@renderer/domains/session";
import { workbenchNavigationStore } from "@renderer/domains/workbench";
import { activateWorkspace } from "@renderer/domains/workbench";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { LOCAL_FOLDER_PROJECT_ID } from "@shared/workspace/localFolderProjectId";
import { getWorkspaceRpc } from "../daemon/daemonWorkspaceClient";
import { toFolderWorkspaceItem } from "../local-folder/folderWorkspaceItems";
import { isFolderWorkspace } from "../local-folder/localFolder";
import type { DaemonLocalFolder } from "../local-folder/snapshotTypes";
import { getWorkspaces } from "../state/workspaceLookups";
import { selectAfterClose } from "./selectAfterClose";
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
    fileTreeStore.getState().incrementFileTreeRefreshVersion(entry.worktreePath, []);
  }
  activateWorkspace({ workspaceId: folder.id, projectId: LOCAL_FOLDER_PROJECT_ID });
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

  try {
    const workspaceRpc = await getWorkspaceRpc();
    await workspaceRpc.deleteLocalFolder({ id: folderId });
  } catch (error) {
    console.error("Failed to delete local folder", error);
    throw new Error(getErrorMessage(error));
  }

  selectAfterClose(folderId);
  removeWorkspace(folderId);
}
