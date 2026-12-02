import { sessionStore } from "@renderer/domains/session";
import { getWorkspace, projectStore } from "@renderer/domains/workspace";
import { getDesktopHostBridge } from "@renderer/transport/host/hostBridge";
import { type ExternalAppId, SYSTEM_FILE_MANAGER_APP_ID } from "../../../../shared/contracts/externalApps";

/** Opens a workspace's folder in an external app, and remembers that app for the quick-open action. */
export async function openWorkspaceInExternalApp(workspaceId: string, appId: ExternalAppId): Promise<void> {
  const organizationId = sessionStore.getState().selectedOrganizationId ?? "";
  if (await openWorkspaceRoot(workspaceId, appId)) {
    projectStore.getState().setLastUsedExternalAppId(organizationId, appId);
  }
}

/** Opens a workspace's folder in the system's file manager. */
export async function openWorkspaceInFileManager(workspaceId: string): Promise<void> {
  await openWorkspaceRoot(workspaceId, SYSTEM_FILE_MANAGER_APP_ID);
}

async function openWorkspaceRoot(
  workspaceId: string,
  appId: ExternalAppId | typeof SYSTEM_FILE_MANAGER_APP_ID,
): Promise<boolean> {
  const workspaceWorktreePath = getWorkspace(workspaceId)?.localPath;
  if (!workspaceWorktreePath) return false;
  try {
    await getDesktopHostBridge().apps.openEntry({ workspaceWorktreePath, appId });
    return true;
  } catch (error) {
    console.error("Failed to open workspace root", appId, error);
    return false;
  }
}
