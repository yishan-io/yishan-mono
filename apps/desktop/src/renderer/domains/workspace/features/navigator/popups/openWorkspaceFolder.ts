import { externalAppPreference, updatePreference } from "@renderer/domains/preferences";
import { getDesktopHostBridge } from "@renderer/transport/host/bridge";
import { type ExternalAppId, SYSTEM_FILE_MANAGER_APP_ID } from "@shared/external-apps/externalApps";
import { getWorkspace } from "../../../queries/workspaceLookups";

/** Opens a workspace's folder in an external app, and remembers that app for the quick-open action. */
export async function openWorkspaceInExternalApp(workspaceId: string, appId: ExternalAppId): Promise<void> {
  if (await openFolder(workspaceId, appId)) {
    await updatePreference(externalAppPreference, { lastUsedId: appId });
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
