import { isGitProject, useProject } from "../queries/projectLookups";
import { useWorkspace } from "../queries/workspaceLookups";
import { workspaceStore } from "../state/workspaceStore";

/**
 * The selected workspace and its project, or the selected project when it has
 * no workspace. The ids are known before the lists have loaded. isGit is false
 * for a folder project, which has no branches, pull requests or more workspaces.
 */
export function useSelectedWorkspace() {
  const workspaceId = workspaceStore((state) => state.activeWorkspaceId);
  const activeProjectId = workspaceStore((state) => state.activeProjectId);
  const workspace = useWorkspace(workspaceId);
  const projectId = workspace ? workspace.projectId : activeProjectId;
  const project = useProject(projectId);
  const isGit = isGitProject(project);
  return { workspaceId, workspace, projectId, project, isGit };
}
