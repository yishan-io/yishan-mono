import { sessionStore } from "@renderer/domains/session";
import { getDesktopHostBridge } from "@renderer/transport/host/bridge";
import { type ExternalAppId, SYSTEM_FILE_MANAGER_APP_ID } from "../../../externalApps";
import { projectStore } from "../../../state/projectStore";
import { getWorkspace } from "../../../state/workspaceLookups";

/** Opens a workspace's folder in an external app, and remembers that app for the quick-open action. */
export async function openWorkspaceInExternalApp(workspaceId: string, appId: ExternalAppId): Promise<void> {
  const organizationId = sessionStore.getState().selectedOrganizationId ?? "";
  if (await openFolder(workspaceId, appId)) {
    projectStore.getState().setLastUsedExternalAppId(organizationId, appId);
  }
}

/** Opens a workspace's folder in the system's file manager. */
export async function openWorkspaceInFileManager(workspaceId: string): Promise<void> {
  await openFolder(workspaceId, SYSTEM_FILE_MANAGER_APP_ID);
}

async function openFolder(
  workspaceId: string,
  appId: ExternalAppId | typeof SYSTEM_FILE_MANAGER_APP_ID,
): Promise<boolean> {
  const workspaceWorktreePath = getWorkspace(workspaceId)?.localPath;
  if (!workspaceWorktreePath) return false;
  try {
    await getDesktopHostBridge().apps.openEntry({ workspaceWorktreePath, appId });
    return true;
  } catch (error) {
    console.error("Failed to open workspace folder", appId, error);
    return false;
  }
}
