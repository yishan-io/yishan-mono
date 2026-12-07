import type { ProjectWithWorkspaces, WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { projectPrimaryWorkspace, useProjects } from "./projectLookups";
import { useWorkspaces } from "./workspaceLookups";

/**
 * Where work can be pinned: a project, or a local folder standing in for one. A folder's id is its workspace's id,
 * the value the daemon takes as the project of a folder's scheduled jobs and local tasks.
 */
export type ProjectOrFolder = {
  id: string;
  kind: "project" | "folder";
  name: string;
  icon: string;
  color: string;
  /** Where it runs on this machine: the project's primary checkout, or the folder itself. */
  workspace: WorkspaceRecord | undefined;
};

const listed = new WeakMap<ProjectWithWorkspaces[], WeakMap<WorkspaceRecord[], ProjectOrFolder[]>>();

/** The projects followed by the local folders, one stable list per pair of sources. */
function projectsAndFoldersOf(projects: ProjectWithWorkspaces[], workspaces: WorkspaceRecord[]): ProjectOrFolder[] {
  let byWorkspaces = listed.get(projects);
  if (!byWorkspaces) {
    byWorkspaces = new WeakMap();
    listed.set(projects, byWorkspaces);
  }
  let list = byWorkspaces.get(workspaces);
  if (!list) {
    list = [
      ...projects.map(
        (project): ProjectOrFolder => ({
          id: project.id,
          kind: "project",
          name: project.name,
          icon: project.icon,
          color: project.color,
          workspace: projectPrimaryWorkspace(project),
        }),
      ),
      ...workspaces
        .filter((workspace) => workspace.kind === "folder")
        .map(
          (folder): ProjectOrFolder => ({
            id: folder.id,
            kind: "folder",
            name: folder.name,
            icon: folder.icon || "folder",
            color: folder.color || "text.secondary",
            workspace: folder,
          }),
        ),
    ];
    byWorkspaces.set(workspaces, list);
  }
  return list;
}

/** Subscribes to the projects, hidden ones included, followed by the local folders. */
export function useProjectsAndFolders(): ProjectOrFolder[] {
  return projectsAndFoldersOf(useProjects(), useWorkspaces());
}

/** Subscribes to the project or local folder with this id. */
export function useProjectOrFolder(id: string | null | undefined): ProjectOrFolder | undefined {
  const entries = useProjectsAndFolders();
  return id ? entries.find((entry) => entry.id === id) : undefined;
}
