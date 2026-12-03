import type { WorkspacePullRequest } from "@shared/contracts/generated/daemon";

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
  pullRequestByWorkspaceId: Record<string, WorkspacePullRequest | undefined>;
  currentBranchByWorkspaceId: Record<string, string>;
  gitChangesCountByWorkspaceId: Record<string, number>;
  gitRefreshVersionByWorktreePath: Record<string, number>;
  setWorkspacePullRequest: (workspaceId: string, pullRequest?: WorkspacePullRequest) => void;
  setWorkspaceCurrentBranch: (workspaceId: string, branch: string) => void;
  setWorkspaceGitChangesCount: (workspaceId: string, count: number) => void;
  incrementGitRefreshVersion: (workspaceWorktreePath: string) => void;
};

/** Stores workspace-scoped Git projections (PR, branch, change counts, refresh versions). */
export const gitProjectionStore = create<GitProjectionStoreState>()(
  immer((set) => ({
    pullRequestByWorkspaceId: {},
    currentBranchByWorkspaceId: {},
    gitChangesCountByWorkspaceId: {},
    gitRefreshVersionByWorktreePath: {},

    setWorkspacePullRequest: (workspaceId, pullRequest) => {
      set((state) => {
        state.pullRequestByWorkspaceId[workspaceId] = pullRequest;
      });
    },
    setWorkspaceCurrentBranch: (workspaceId, branch) => {
      set((state) => {
        state.currentBranchByWorkspaceId[workspaceId] = branch;
      });
    },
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
