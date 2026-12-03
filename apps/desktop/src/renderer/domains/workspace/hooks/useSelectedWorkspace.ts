import { LOCAL_FOLDER_PROJECT_ID } from "@shared/workspace/localFolderProjectId";
import { isFolderWorkspace } from "../project/localFolder";
import { resolveWorkspaceProjectId } from "../project/workspaceProject";
import { useProject } from "../state/projectLookups";
import { useWorkspace } from "../state/workspaceLookups";
import { workspaceSelectionStore } from "../state/workspaceSelectionStore";

/**
 * The selected workspace and its project, or the selected project when it has
 * no workspace. The ids are known before the lists have loaded.
 */
export function useSelectedWorkspace() {
  const workspaceId = workspaceSelectionStore((state) => state.activeWorkspaceId);
  const activeProjectId = workspaceSelectionStore((state) => state.activeProjectId);
  const workspace = useWorkspace(workspaceId);
  const projectId = workspace ? resolveWorkspaceProjectId(workspace) : activeProjectId;
  const project = useProject(projectId);
  const isLocalFolder = isFolderWorkspace(workspace) || projectId === LOCAL_FOLDER_PROJECT_ID;
  return { workspaceId, workspace, projectId, project, isLocalFolder };
}
