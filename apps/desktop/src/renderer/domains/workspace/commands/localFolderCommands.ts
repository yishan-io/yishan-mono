import { fileTreeStore } from "@renderer/domains/files";
import { getQueryScope } from "@renderer/domains/session";
import type { WorkspaceImportLocalPathFolder, WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { LOCAL_FOLDER_PROJECT_ID } from "@shared/workspace/localFolderProjectId";
import { getWorkspaceRpc } from "../daemon/daemonWorkspaceClient";
import { isFolderWorkspace } from "../local-folder/localFolder";
import { getWorkspaces } from "../state/workspaceLookups";
import { workspaceSelectionStore } from "../state/workspaceSelectionStore";
import { selectAfterClose } from "./selectAfterClose";
import { removeWorkspace, updateLocalFolders } from "./workspaceCaches";
import { resolveWorkspaceAfterClose } from "./workspaceCloseSelection";
import { buildWorkspaceOpenProjectEntries, openWorkspaceEntries } from "./workspaceWarmupCommand";

/** The workspace row of a folder the daemon just created, as the folder list would hold it. */
function toFolderRecord(folder: WorkspaceImportLocalPathFolder, nodeId: string | null | undefined): WorkspaceRecord {
  return {
    ...folder,
    organizationId: "",
    projectId: "",
    nodeId: nodeId?.trim() ?? "",
    kind: "folder",
    status: "active",
    state: folder.state ?? "active",
    createdAt: "",
    updatedAt: "",
  };
}

/**
 * Adds a daemon-created non-git local folder to the cached folders and opens
 * it like an imported primary workspace. Folders are org-independent.
 */
export async function applyLocalFolderImport(folder: WorkspaceImportLocalPathFolder): Promise<void> {
  if (!folder?.id) {
    throw new Error("Daemon local folder response is empty");
  }

  const item = toFolderRecord(folder, getQueryScope().daemonId);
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
  workspaceSelectionStore.getState().activateWorkspace({ workspaceId: folder.id, projectId: LOCAL_FOLDER_PROJECT_ID });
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
