import { LOCAL_FOLDER_PROJECT_ID } from "@shared/workspace/localFolderProjectId";
import { isFolderWorkspace } from "../local-folder/localFolder";
import { useProjects } from "../state/projectLookups";
import { useWorkspaces } from "../state/workspaceLookups";
import { workspaceSelectionStore } from "../state/workspaceSelectionStore";

/** The active project and workspace; either may be missing. */
export function useActiveSelection() {
  const projects = useProjects();
  const workspaces = useWorkspaces();
  const projectId = workspaceSelectionStore((state) => state.activeProjectId);
  const workspaceId = workspaceSelectionStore((state) => state.activeWorkspaceId);
  const workspace = workspaces.find((candidate) => candidate.id === workspaceId);

  return {
    projectId,
    workspaceId,
    project: projects.find((candidate) => candidate.id === projectId),
    workspace,
    isLocalFolder: isFolderWorkspace(workspace) || projectId === LOCAL_FOLDER_PROJECT_ID,
  };
}
