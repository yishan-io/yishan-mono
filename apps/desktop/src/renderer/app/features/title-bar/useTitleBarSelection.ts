import { isFolderWorkspace, useProjects, useWorkspaces, workspaceSelectionStore } from "@renderer/domains/workspace";
import { LOCAL_FOLDER_PROJECT_ID } from "@shared/workspace/localFolderProjectId";

/** The project and workspace the title bar shows. */
export function useTitleBarSelection() {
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
