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
