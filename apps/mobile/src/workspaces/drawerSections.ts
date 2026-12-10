import type { ProjectWithWorkspaces, WorkspaceRecord } from "@yishan-io/core/daemon/generated";

/** One project in the drawer with its open workspaces. */
export type DrawerProject = {
  projectId: string;
  name: string;
  /** The project's icon id and color, as the desktop's left pane shows them. */
  icon: string;
  color: string;
  /** A local folder: one row in the drawer, named after the project, standing for its only workspace. */
  isFolder: boolean;
  workspaces: WorkspaceRecord[];
};

/** Visible projects with their open workspaces, the project's own checkout first. */
export function toDrawerProjects(projects: ProjectWithWorkspaces[]): DrawerProject[] {
  return projects
    .filter((project) => !project.hidden)
    .map((project) => {
      const open = project.workspaces.filter((workspace) => workspace.status !== "closed");
      return {
        projectId: project.id,
        name: project.name,
        icon: project.icon,
        color: project.color,
        isFolder: project.sourceType === "folder",
        workspaces: [
          ...open.filter((workspace) => workspace.kind === "primary"),
          ...open.filter((workspace) => workspace.kind !== "primary"),
        ],
      };
    })
    .filter((project) => project.workspaces.length > 0);
}

/** Every workspace in the drawer, by id. */
export function indexWorkspaces(
  projects: DrawerProject[],
): Map<string, { workspace: WorkspaceRecord; project: DrawerProject }> {
  const index = new Map<string, { workspace: WorkspaceRecord; project: DrawerProject }>();
  for (const project of projects) {
    for (const workspace of project.workspaces) index.set(workspace.id, { workspace, project });
  }
  return index;
}

/** The workspace to open after connecting: the last one if it is still there, else the first, with the drawer open. */
export function pickStartWorkspace(
  projects: DrawerProject[],
  lastWorkspaceId: string | null,
): { workspaceId: string | null; openDrawer: boolean } {
  if (lastWorkspaceId && indexWorkspaces(projects).has(lastWorkspaceId)) {
    return { workspaceId: lastWorkspaceId, openDrawer: false };
  }
  return { workspaceId: projects[0]?.workspaces[0]?.id ?? null, openDrawer: true };
}

/** The name a workspace goes by: a folder's by its project, the primary checkout by its branch, others by name. */
export function workspaceLabel(workspace: WorkspaceRecord, project: Pick<DrawerProject, "name" | "isFolder">): string {
  if (project.isFolder) return project.name;
  if (workspace.kind === "primary") return workspace.branch?.trim() || workspace.name;
  return workspace.name;
}
