/**
 * Git feature projection Store (desktop6-adjust.md W4).
 *
 * Owns Git and pull-request projections for open workspaces: live PR,
 * current branch, git change counts, and the git refresh
 * version per worktree path. Previously these lived in the Workspace feature
 * (`workspaceProjectionStore`); Git owns Git polling and projection updates.
 */
import { create } from "zustand";
import { immer } from "zustand/middleware/immer";

export type GitProjectionStoreState = {
  gitChangesCountByWorkspaceId: Record<string, number>;
  gitRefreshVersionByWorktreePath: Record<string, number>;
  setWorkspaceGitChangesCount: (workspaceId: string, count: number) => void;
  incrementGitRefreshVersion: (workspaceWorktreePath: string) => void;
};

/** Stores workspace-scoped Git projections (PR, branch, change counts, refresh versions). */
export const gitProjectionStore = create<GitProjectionStoreState>()(
  immer((set) => ({
    gitChangesCountByWorkspaceId: {},
    gitRefreshVersionByWorktreePath: {},

    setWorkspaceGitChangesCount: (workspaceId, count) => {
      set((state) => {
        state.gitChangesCountByWorkspaceId[workspaceId] = count;
      });
    },
    incrementGitRefreshVersion: (workspaceWorktreePath) => {
      const normalizedPath = workspaceWorktreePath.trim();
      if (!normalizedPath) {
        return;
      }
      set((state) => {
        state.gitRefreshVersionByWorktreePath[normalizedPath] =
          (state.gitRefreshVersionByWorktreePath[normalizedPath] ?? 0) + 1;
      });
    },
  })),
);
