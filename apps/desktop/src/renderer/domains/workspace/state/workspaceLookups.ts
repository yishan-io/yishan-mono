import type { WorkspaceItem } from "../workspaceTypes";
import { workspaceStore } from "./workspaceStore";

/**
 * Reads of single workspaces for other Domains and App. Callers ask for the
 * workspace they need instead of scanning the whole list, so the data source
 * behind these can change without touching them.
 */

/** The workspace with this id, if it is loaded. */
export function getWorkspace(workspaceId: string | null | undefined): WorkspaceItem | undefined {
  if (!workspaceId) return undefined;
  return workspaceStore.getState().workspaces.find((workspace) => workspace.id === workspaceId);
}

/** The workspace checked out at this worktree path, if it is loaded. */
export function getWorkspaceByWorktreePath(worktreePath: string | null | undefined): WorkspaceItem | undefined {
  const path = worktreePath?.trim();
  if (!path) return undefined;
  return workspaceStore.getState().workspaces.find((workspace) => workspace.worktreePath?.trim() === path);
}

/** Subscribes to the workspace with this id; re-renders when it changes or goes away. */
export function useWorkspace(workspaceId: string | null | undefined): WorkspaceItem | undefined {
  return workspaceStore((state) =>
    workspaceId ? state.workspaces.find((workspace) => workspace.id === workspaceId) : undefined,
  );
}

/** All loaded workspaces, in navigator order within each project. */
export function getWorkspaces(): WorkspaceItem[] {
  return workspaceStore.getState().workspaces;
}

/** Subscribes to all loaded workspaces. */
export function useWorkspaces(): WorkspaceItem[] {
  return workspaceStore((state) => state.workspaces);
}
