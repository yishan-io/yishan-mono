import type { ProjectWithWorkspaces, WorkspaceRecord } from "@yishan-io/core/daemon/generated";
import { getProjects, isProjectsLoaded, useProjects } from "./projectLookups";

/** Reads of workspace data for other Domains and App: the workspaces of the cached projects, for the current session scope. */

/** A closed workspace only reaches the list as the daemon's overlay of one just closed on this host. */
function isOpen(workspace: WorkspaceRecord): boolean {
  return workspace.status !== "closed";
}

const workspacesByProjects = new WeakMap<ProjectWithWorkspaces[], WorkspaceRecord[]>();

/** The open workspaces of the projects in stored order, kept stable per project list. */
function projectWorkspacesOf(projects: ProjectWithWorkspaces[]): WorkspaceRecord[] {
  let workspaces = workspacesByProjects.get(projects);
  if (!workspaces) {
    workspaces = projects.flatMap((project) => project.workspaces.filter(isOpen));
    workspacesByProjects.set(projects, workspaces);
  }
  return workspaces;
}

/** All loaded workspaces: each project's in stored order. */
export function getWorkspaces(): WorkspaceRecord[] {
  return projectWorkspacesOf(getProjects());
}

/** True once the workspace list of the current scope has loaded. */
export function isWorkspaceListLoaded(): boolean {
  return isProjectsLoaded();
}

/** Subscribes to all loaded workspaces. */
export function useWorkspaces(): WorkspaceRecord[] {
  return projectWorkspacesOf(useProjects());
}

/** The workspace with this id, if it is loaded. */
export function getWorkspace(workspaceId: string | null | undefined): WorkspaceRecord | undefined {
  if (!workspaceId) return undefined;
  return getWorkspaces().find((workspace) => workspace.id === workspaceId);
}

/** Subscribes to the workspace with this id; re-renders when it changes or goes away. */
export function useWorkspace(workspaceId: string | null | undefined): WorkspaceRecord | undefined {
  const workspaces = useWorkspaces();
  return workspaceId ? workspaces.find((workspace) => workspace.id === workspaceId) : undefined;
}
