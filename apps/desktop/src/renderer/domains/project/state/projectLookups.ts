import type { WorkspaceProjectRecord } from "../projectTypes";
import { projectStore } from "./projectStore";

/**
 * Reads of single projects for other Domains and App. Callers ask for the
 * project they need instead of scanning the whole list, so the data source
 * behind these can change without touching them.
 */

/** The project with this id, if it is loaded. */
export function getProject(projectId: string | null | undefined): WorkspaceProjectRecord | undefined {
  if (!projectId) return undefined;
  return projectStore.getState().projects.find((project) => project.id === projectId);
}

/** The project a workspace belongs to (folder workspaces carry it as repoId). */
export function getProjectOfWorkspace(
  workspace: { projectId?: string; repoId?: string } | null | undefined,
): WorkspaceProjectRecord | undefined {
  return getProject(workspace?.projectId ?? workspace?.repoId);
}

/** Subscribes to the project with this id; re-renders when it changes or goes away. */
export function useProject(projectId: string | null | undefined): WorkspaceProjectRecord | undefined {
  return projectStore((state) => (projectId ? state.projects.find((project) => project.id === projectId) : undefined));
}

/** All projects of the organization, hidden ones included, in stored order. */
export function getProjects(): WorkspaceProjectRecord[] {
  return projectStore.getState().projects;
}

/** Subscribes to all projects of the organization, hidden ones included. */
export function useProjects(): WorkspaceProjectRecord[] {
  return projectStore((state) => state.projects);
}

/** The ids of the projects the navigator shows. */
export function getVisibleProjectIds(): string[] {
  return projectStore.getState().displayProjectIds;
}

/** Subscribes to the ids of the projects the navigator shows. */
export function useVisibleProjectIds(): string[] {
  return projectStore((state) => state.displayProjectIds);
}

/** Subscribes to whether the first project list has loaded. */
export function useIsProjectsLoaded(): boolean {
  return projectStore((state) => state.isProjectsLoaded);
}
