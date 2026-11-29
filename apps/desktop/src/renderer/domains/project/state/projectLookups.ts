import { getQueryScope, sessionStore, useQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/queryClient";
import { useQueryCacheData, useQueryCacheLoaded } from "@renderer/useQueryCacheData";
import type { ExternalAppId } from "@shared/contracts/externalApps";
import type { WorkspaceProjectRecord } from "../projectTypes";
import { EMPTY_PROJECT_SNAPSHOT, type ProjectSnapshot, projectKeys } from "../queries/projectKeys";
import { type ProjectStoreState, projectStore } from "./projectStore";

/**
 * Reads of project data for other Domains and App. The data is the cached
 * project snapshot of the current session scope (projectQueries), loaded by
 * the workspace snapshot flow; callers ask for what they need, so they do not
 * depend on where it is kept.
 */

const visibleIdsByProjects = new WeakMap<WorkspaceProjectRecord[], string[]>();

/** The ids of the projects that are not hidden, kept stable per project list. */
function visibleIdsOf(projects: WorkspaceProjectRecord[]): string[] {
  let ids = visibleIdsByProjects.get(projects);
  if (!ids) {
    ids = projects.filter((project) => !project.hidden).map((project) => project.id);
    visibleIdsByProjects.set(projects, ids);
  }
  return ids;
}

/** The cached project snapshot of the current scope. */
export function getProjectSnapshot(): ProjectSnapshot {
  return (
    rendererQueryClient.getQueryData<ProjectSnapshot>(projectKeys.listWithWorkspaces(getQueryScope())) ??
    EMPTY_PROJECT_SNAPSHOT
  );
}

/** Subscribes to the cached project snapshot of the current scope. */
export function useProjectSnapshot(): ProjectSnapshot {
  return useQueryCacheData<ProjectSnapshot>(projectKeys.listWithWorkspaces(useQueryScope())) ?? EMPTY_PROJECT_SNAPSHOT;
}

/** The project with this id, if it is loaded. */
export function getProject(projectId: string | null | undefined): WorkspaceProjectRecord | undefined {
  if (!projectId) return undefined;
  return getProjects().find((project) => project.id === projectId);
}

/** The project a workspace belongs to (folder workspaces carry it as repoId). */
export function getProjectOfWorkspace(
  workspace: { projectId?: string; repoId?: string } | null | undefined,
): WorkspaceProjectRecord | undefined {
  return getProject(workspace?.projectId ?? workspace?.repoId);
}

/** Subscribes to the project with this id; re-renders when it changes or goes away. */
export function useProject(projectId: string | null | undefined): WorkspaceProjectRecord | undefined {
  const { projects } = useProjectSnapshot();
  return projectId ? projects.find((project) => project.id === projectId) : undefined;
}

/** All projects of the organization, hidden ones included, in stored order. */
export function getProjects(): WorkspaceProjectRecord[] {
  return getProjectSnapshot().projects;
}

/** Subscribes to all projects of the organization, hidden ones included. */
export function useProjects(): WorkspaceProjectRecord[] {
  return useProjectSnapshot().projects;
}

/** The ids of the projects the navigator shows. */
export function getVisibleProjectIds(): string[] {
  return visibleIdsOf(getProjects());
}

/** Subscribes to the ids of the projects the navigator shows. */
export function useVisibleProjectIds(): string[] {
  return visibleIdsOf(useProjects());
}

/** Subscribes to whether the first project list has loaded. */
/** True once the current scope's project snapshot has loaded. */
export function isProjectSnapshotLoaded(): boolean {
  return rendererQueryClient.getQueryData(projectKeys.listWithWorkspaces(getQueryScope())) !== undefined;
}

export function useIsProjectsLoaded(): boolean {
  return useQueryCacheLoaded(projectKeys.listWithWorkspaces(useQueryScope()));
}

function lastUsedExternalAppIdOf(
  state: ProjectStoreState,
  organizationId: string | undefined,
): ExternalAppId | undefined {
  return state.organizationPreferencesById?.[organizationId?.trim() ?? ""]?.lastUsedExternalAppId;
}

/** The external app last used in the selected organization. */
export function getLastUsedExternalAppId(): ExternalAppId | undefined {
  return lastUsedExternalAppIdOf(projectStore.getState(), sessionStore.getState().selectedOrganizationId);
}

/** The external app last used in the selected organization, for React. */
export function useLastUsedExternalAppId(): ExternalAppId | undefined {
  const organizationId = sessionStore((state) => state.selectedOrganizationId);
  return projectStore((state) => lastUsedExternalAppIdOf(state, organizationId));
}
