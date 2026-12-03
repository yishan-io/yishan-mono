import { getQueryScope, sessionStore, useQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { useQueryCacheData, useQueryCacheLoaded } from "@renderer/query/useQueryCacheData";
import type { ExternalAppId } from "@shared/contracts/externalApps";
import type { ProjectWithWorkspaces } from "@shared/contracts/generated/daemon";
import { EMPTY_PROJECTS, projectKeys } from "../queries/projectKeys";
import { type ProjectStoreState, projectStore } from "./projectStore";

/**
 * Reads of project data for other Domains and App. The data is the daemon's
 * project list of the current session scope as cached by projectQueries,
 * loaded by refreshWorkspaceLists; callers ask for what they need, so they
 * do not depend on where it is kept.
 */

const visibleByProjects = new WeakMap<ProjectWithWorkspaces[], ProjectWithWorkspaces[]>();

/** The projects that are not hidden, kept stable per project list. */
function visibleOf(projects: ProjectWithWorkspaces[]): ProjectWithWorkspaces[] {
  let visible = visibleByProjects.get(projects);
  if (!visible) {
    visible = projects.filter((project) => !project.hidden);
    visibleByProjects.set(projects, visible);
  }
  return visible;
}

/** The project with this id, if it is loaded. */
export function getProject(projectId: string | null | undefined): ProjectWithWorkspaces | undefined {
  if (!projectId) return undefined;
  return getProjects().find((project) => project.id === projectId);
}

/** The project a workspace belongs to; folder workspaces have none. */
export function getProjectOfWorkspace(
  workspace: { projectId?: string } | null | undefined,
): ProjectWithWorkspaces | undefined {
  return getProject(workspace?.projectId);
}

/** Subscribes to the project with this id; re-renders when it changes or goes away. */
export function useProject(projectId: string | null | undefined): ProjectWithWorkspaces | undefined {
  const projects = useProjects();
  return projectId ? projects.find((project) => project.id === projectId) : undefined;
}

/** All projects of the organization, hidden ones included, in stored order. */
export function getProjects(): ProjectWithWorkspaces[] {
  return (
    rendererQueryClient.getQueryData<ProjectWithWorkspaces[]>(projectKeys.listWithWorkspaces(getQueryScope())) ??
    EMPTY_PROJECTS
  );
}

/** Subscribes to all projects of the organization, hidden ones included. */
export function useProjects(): ProjectWithWorkspaces[] {
  return useQueryCacheData<ProjectWithWorkspaces[]>(projectKeys.listWithWorkspaces(useQueryScope())) ?? EMPTY_PROJECTS;
}

/** The projects the navigator shows. */
export function getVisibleProjects(): ProjectWithWorkspaces[] {
  return visibleOf(getProjects());
}

/** Subscribes to the projects the navigator shows. */
export function useVisibleProjects(): ProjectWithWorkspaces[] {
  return visibleOf(useProjects());
}

/** The ids of the projects the navigator shows. */
export function getVisibleProjectIds(): string[] {
  return getVisibleProjects().map((project) => project.id);
}

/** True once the current scope's project list has loaded. */
export function isProjectsLoaded(): boolean {
  return rendererQueryClient.getQueryData(projectKeys.listWithWorkspaces(getQueryScope())) !== undefined;
}

/** Subscribes to whether the first project list has loaded. */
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
