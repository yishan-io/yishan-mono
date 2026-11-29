import { getProjectSnapshot, isProjectSnapshotLoaded, useProjectSnapshot } from "@renderer/domains/project";
import { getQueryScope, useQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/queryClient";
import { useQueryCacheData } from "@renderer/useQueryCacheData";
import { workspaceKeys } from "../queries/workspaceQueries";
import type { WorkspaceItem } from "../workspaceTypes";

/**
 * Reads of workspace data for other Domains and App: the project workspaces
 * of the cached project snapshot followed by the cached local folders, for
 * the current session scope.
 */

const NO_WORKSPACES: WorkspaceItem[] = [];
const combined = new WeakMap<WorkspaceItem[], WeakMap<WorkspaceItem[], WorkspaceItem[]>>();

/** One stable list per pair of sources, so subscribers re-render only when either changes. */
function combine(projectWorkspaces: WorkspaceItem[], folders: WorkspaceItem[]): WorkspaceItem[] {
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
export function getWorkspaces(): WorkspaceItem[] {
  const folders =
    rendererQueryClient.getQueryData<WorkspaceItem[]>(workspaceKeys.localFolders(getQueryScope())) ?? NO_WORKSPACES;
  return combine(getProjectSnapshot().workspaces, folders);
}

/** True once both workspace sources of the current scope have loaded. */
export function isWorkspaceListLoaded(): boolean {
  return (
    isProjectSnapshotLoaded() &&
    rendererQueryClient.getQueryData(workspaceKeys.localFolders(getQueryScope())) !== undefined
  );
}

/** Subscribes to all loaded workspaces. */
export function useWorkspaces(): WorkspaceItem[] {
  const { workspaces } = useProjectSnapshot();
  const folders = useQueryCacheData<WorkspaceItem[]>(workspaceKeys.localFolders(useQueryScope())) ?? NO_WORKSPACES;
  return combine(workspaces, folders);
}

/** The workspace with this id, if it is loaded. */
export function getWorkspace(workspaceId: string | null | undefined): WorkspaceItem | undefined {
  if (!workspaceId) return undefined;
  return getWorkspaces().find((workspace) => workspace.id === workspaceId);
}

/** The workspace checked out at this worktree path, if it is loaded. */
export function getWorkspaceByWorktreePath(worktreePath: string | null | undefined): WorkspaceItem | undefined {
  const path = worktreePath?.trim();
  if (!path) return undefined;
  return getWorkspaces().find((workspace) => workspace.worktreePath?.trim() === path);
}

/** Subscribes to the workspace with this id; re-renders when it changes or goes away. */
export function useWorkspace(workspaceId: string | null | undefined): WorkspaceItem | undefined {
  const workspaces = useWorkspaces();
  return workspaceId ? workspaces.find((workspace) => workspace.id === workspaceId) : undefined;
}
