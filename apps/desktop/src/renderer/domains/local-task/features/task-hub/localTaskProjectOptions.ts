import { isFolderWorkspace, workspaceName } from "@renderer/domains/workspace";
import type { ProjectWithWorkspaces, WorkspaceRecord } from "@shared/contracts/generated/daemon";

/** A synthetic Local Task project mapped from a folder workspace. */
export type FolderWorkspaceProjectOption = {
  id: string;
  name: string;
  icon: string;
  color: string;
  organizationId?: undefined;
};

/** Maps folder workspaces to their synthetic Local Task project records. */
export function getFolderWorkspaceProjectOptions(workspaces: WorkspaceRecord[]): FolderWorkspaceProjectOption[] {
  return workspaces.flatMap((workspace) =>
    isFolderWorkspace(workspace)
      ? [
          {
            id: workspace.id,
            name: workspaceName(workspace),
            icon: "folder",
            color: "text.secondary",
          },
        ]
      : [],
  );
}

/** A project a Local Task can belong to: a real project or a folder workspace standing in for one. */
export type LocalTaskProjectOption = ProjectWithWorkspaces | FolderWorkspaceProjectOption;

/** Merges renderer projects with synthetic folder projects, keyed by project ID. */
export function getLocalTaskProjectOptions(
  projects: ProjectWithWorkspaces[],
  workspaces: WorkspaceRecord[],
): LocalTaskProjectOption[] {
  const projectsById = new Map<string, LocalTaskProjectOption>(projects.map((project) => [project.id, project]));
  for (const folderProject of getFolderWorkspaceProjectOptions(workspaces)) {
    projectsById.set(folderProject.id, folderProject);
  }
  return [...projectsById.values()];
}
