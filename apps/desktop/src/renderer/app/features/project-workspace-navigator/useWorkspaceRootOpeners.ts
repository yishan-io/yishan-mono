import { sessionStore } from "@renderer/domains/session";
import { deleteLocalFolder, getWorkspace, projectStore } from "@renderer/domains/workspace";
import { getDesktopHostBridge } from "@renderer/platform/hostBridge";
import { type ExternalAppId, SYSTEM_FILE_MANAGER_APP_ID } from "../../../../shared/contracts/externalApps";

type UseWorkspaceRootOpenersInput = {
  contextWorkspaceId: string | undefined;
  closeWorkspaceMenus: () => void;
};

/** Provides workspace context-menu actions that open or remove a workspace root folder. */
export function useWorkspaceRootOpeners({ contextWorkspaceId, closeWorkspaceMenus }: UseWorkspaceRootOpenersInput) {
  /** Opens one workspace root path in a selected external app preset. */
  const handleOpenWorkspaceInExternalApp = async (appId: ExternalAppId) => {
    const targetWorkspaceId = contextWorkspaceId;
    if (!targetWorkspaceId) {
      return;
    }

    const targetWorkspace = getWorkspace(targetWorkspaceId);
    const targetWorktreePath = targetWorkspace?.localPath;
    if (!targetWorktreePath) {
      closeWorkspaceMenus();
      return;
    }

    const selectedOrganizationId = sessionStore.getState().selectedOrganizationId ?? "";

    try {
      await getDesktopHostBridge().apps.openEntry({
        workspaceWorktreePath: targetWorktreePath,
        appId,
      });
      projectStore.getState().setLastUsedExternalAppId(selectedOrganizationId, appId);
    } catch (error) {
      console.error("Failed to open workspace root in external app", error);
    } finally {
      closeWorkspaceMenus();
    }
  };

  /** Opens one workspace root path in the host OS file manager. */
  const handleOpenWorkspaceInFileManager = async () => {
    const targetWorkspaceId = contextWorkspaceId;
    if (!targetWorkspaceId) {
      return;
    }

    const targetWorkspace = getWorkspace(targetWorkspaceId);
    const targetWorktreePath = targetWorkspace?.localPath;
    if (!targetWorktreePath) {
      closeWorkspaceMenus();
      return;
    }

    try {
      await getDesktopHostBridge().apps.openEntry({
        workspaceWorktreePath: targetWorktreePath,
        appId: SYSTEM_FILE_MANAGER_APP_ID,
      });
    } catch (error) {
      console.error("Failed to open workspace root in file manager", error);
    } finally {
      closeWorkspaceMenus();
    }
  };

  /** Deletes one local folder workspace via its id, then closes its context menu. */
  const handleDeleteLocalFolder = (folderId: string) => {
    closeWorkspaceMenus();
    void deleteLocalFolder(folderId);
  };

  return { handleOpenWorkspaceInExternalApp, handleOpenWorkspaceInFileManager, handleDeleteLocalFolder };
}
