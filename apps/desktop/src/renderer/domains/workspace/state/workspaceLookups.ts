import { getProjects, isProjectsLoaded, useProjects } from "@renderer/domains/project";
import { getQueryScope, useQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/queryClient";
import { useQueryCacheData } from "@renderer/useQueryCacheData";
import type { ProjectWithWorkspaces, WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { workspaceKeys } from "../queries/workspaceQueries";

/**
 * Reads of workspace data for other Domains and App: the workspaces of the
 * cached projects followed by the cached local folders, for the current
 * session scope.
 */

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

const NO_WORKSPACES: WorkspaceRecord[] = [];
const combined = new WeakMap<WorkspaceRecord[], WeakMap<WorkspaceRecord[], WorkspaceRecord[]>>();

/** One stable list per pair of sources, so subscribers re-render only when either changes. */
function combine(projectWorkspaces: WorkspaceRecord[], folders: WorkspaceRecord[]): WorkspaceRecord[] {
  if (folders.length === 0) return projectWorkspaces;
  let byFolders = combined.get(projectWorkspaces);
  if (!byFolders) {
    byFolders = new WeakMap();
    combined.set(projectWorkspaces, byFolders);
  }
  let list = byFolders.get(folders);
  if (!list) {
    list = [...projectWorkspaces, ...folders];
    byFolders.set(folders, list);
  }
  return list;
}

/** All loaded workspaces: each project's in stored order, then the local folders. */
export function getWorkspaces(): WorkspaceRecord[] {
  const folders =
    rendererQueryClient.getQueryData<WorkspaceRecord[]>(workspaceKeys.localFolders(getQueryScope())) ?? NO_WORKSPACES;
  return combine(projectWorkspacesOf(getProjects()), folders);
}

/** True once both workspace sources of the current scope have loaded. */
export function isWorkspaceListLoaded(): boolean {
  return (
    isProjectsLoaded() && rendererQueryClient.getQueryData(workspaceKeys.localFolders(getQueryScope())) !== undefined
  );
}

/** Subscribes to all loaded workspaces. */
export function useWorkspaces(): WorkspaceRecord[] {
  const projectWorkspaces = projectWorkspacesOf(useProjects());
  const folders = useQueryCacheData<WorkspaceRecord[]>(workspaceKeys.localFolders(useQueryScope())) ?? NO_WORKSPACES;
  return combine(projectWorkspaces, folders);
}

/** The workspace with this id, if it is loaded. */
export function getWorkspace(workspaceId: string | null | undefined): WorkspaceRecord | undefined {
  if (!workspaceId) return undefined;
  return getWorkspaces().find((workspace) => workspace.id === workspaceId);
}

/** The workspace checked out at this worktree path, if it is loaded. */
export function getWorkspaceByWorktreePath(worktreePath: string | null | undefined): WorkspaceRecord | undefined {
  const path = worktreePath?.trim();
  if (!path) return undefined;
  return getWorkspaces().find((workspace) => workspace.localPath.trim() === path);
}

/** Subscribes to the workspace with this id; re-renders when it changes or goes away. */
export function useWorkspace(workspaceId: string | null | undefined): WorkspaceRecord | undefined {
  const workspaces = useWorkspaces();
  return workspaceId ? workspaces.find((workspace) => workspace.id === workspaceId) : undefined;
}
