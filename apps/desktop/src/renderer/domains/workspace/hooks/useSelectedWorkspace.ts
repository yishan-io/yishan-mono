import { LOCAL_FOLDER_PROJECT_ID } from "@shared/workspace/localFolderProjectId";
import { isFolderWorkspace } from "../project/localFolder";
import { resolveWorkspaceProjectId } from "../project/workspaceProject";
import { useProject } from "../queries/projectLookups";
import { useWorkspace } from "../queries/workspaceLookups";
import { workspaceStore } from "../state/workspaceStore";

/**
 * The selected workspace and its project, or the selected project when it has
 * no workspace. The ids are known before the lists have loaded.
 */
export function useSelectedWorkspace() {
  const workspaceId = workspaceStore((state) => state.activeWorkspaceId);
  const activeProjectId = workspaceStore((state) => state.activeProjectId);
  const workspace = useWorkspace(workspaceId);
  const projectId = workspace ? resolveWorkspaceProjectId(workspace) : activeProjectId;
  const project = useProject(projectId);
  const isLocalFolder = isFolderWorkspace(workspace) || projectId === LOCAL_FOLDER_PROJECT_ID;
  return { workspaceId, workspace, projectId, project, isLocalFolder };
}
