import { getQueryScope, useQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { useQueryCacheData, useQueryCacheLoaded } from "@renderer/query/useQueryCacheData";
import type { ProjectWithWorkspaces, WorkspaceRecord } from "@yishan-io/core/daemon/generated";
import { projectKeys } from "./projectQueries";

/**
 * Reads of project data for other Domains and App. The data is the daemon's
 * project list of the current session scope as cached by projectQueries,
 * loaded by refreshWorkspaceLists; callers ask for what they need, so they
 * do not depend on where it is kept.
 */

const NO_PROJECTS: ProjectWithWorkspaces[] = [];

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

const selectableByProjects = new WeakMap<ProjectWithWorkspaces[], Map<string, ProjectWithWorkspaces[]>>();

/** The projects that are not hidden plus a hidden selected one, kept stable per project list and selection. */
function selectableOf(projects: ProjectWithWorkspaces[], selectedProjectId: string | null | undefined) {
  if (!selectedProjectId || !projects.some((project) => project.id === selectedProjectId && project.hidden)) {
    return visibleOf(projects);
  }
  let bySelection = selectableByProjects.get(projects);
  if (!bySelection) {
    bySelection = new Map();
    selectableByProjects.set(projects, bySelection);
  }
  let selectable = bySelection.get(selectedProjectId);
  if (!selectable) {
    selectable = projects.filter((project) => !project.hidden || project.id === selectedProjectId);
    bySelection.set(selectedProjectId, selectable);
  }
  return selectable;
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
    NO_PROJECTS
  );
}

/** Subscribes to all projects of the organization, hidden ones included. */
export function useProjects(): ProjectWithWorkspaces[] {
  return useQueryCacheData<ProjectWithWorkspaces[]>(projectKeys.listWithWorkspaces(useQueryScope())) ?? NO_PROJECTS;
}

/** The projects the navigator shows. */
export function getVisibleProjects(): ProjectWithWorkspaces[] {
  return visibleOf(getProjects());
}

/** Subscribes to the projects the navigator shows. */
export function useVisibleProjects(): ProjectWithWorkspaces[] {
  return visibleOf(useProjects());
}

/**
 * Subscribes to the projects a project picker offers: those the navigator
 * shows, plus `selectedProjectId` when it is hidden, so a chosen project
 * still shows as the value.
 */
export function useSelectableProjects(selectedProjectId?: string | null): ProjectWithWorkspaces[] {
  return selectableOf(useProjects(), selectedProjectId);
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

/** The project's own checkout; a project created from a repository URL has none. */
export function projectPrimaryWorkspace(
  project: Pick<ProjectWithWorkspaces, "workspaces">,
): WorkspaceRecord | undefined {
  return project.workspaces.find((workspace) => workspace.kind === "primary");
}

/**
 * Whether the project is a git checkout and so can have more workspaces, branches, pull requests, scripts and commands.
 * A folder project is a plain directory with its one primary workspace.
 */
export function isGitProject(project: Pick<ProjectWithWorkspaces, "sourceType"> | undefined): boolean {
  return project?.sourceType !== "folder";
}
