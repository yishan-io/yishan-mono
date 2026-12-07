import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { projectPrimaryWorkspace, useProjects } from "./projectLookups";
import { useWorkspaces } from "./workspaceLookups";

/**
 * Where work can be pinned: a project, or a local folder standing in for one. A folder's id is its workspace's id,
 * the value the daemon takes as the project of a folder's scheduled jobs.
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

/** Subscribes to the projects, hidden ones included, followed by the local folders. */
export function useProjectsAndFolders(): ProjectOrFolder[] {
  const projects = useProjects();
  const workspaces = useWorkspaces();
  return [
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
}

/** Subscribes to the project or local folder with this id. */
export function useProjectOrFolder(id: string | null | undefined): ProjectOrFolder | undefined {
  const entries = useProjectsAndFolders();
  return id ? entries.find((entry) => entry.id === id) : undefined;
}
