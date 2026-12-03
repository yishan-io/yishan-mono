import { refreshWorkspaceLists } from "../queries/workspaceListRefresh";
import { workspaceStore } from "../state/workspaceStore";

/**
 * Selects a workspace that was just created. The lists are refetched first: a
 * workspace that is not listed yet would show as an empty page.
 */
export async function openNewWorkspace(workspaceId: string, projectId: string): Promise<void> {
  try {
    await refreshWorkspaceLists();
  } catch (error) {
    console.error("Failed to load the new workspace", error);
    return;
  }

  workspaceStore.getState().activateWorkspace({ workspaceId, projectId });
}
