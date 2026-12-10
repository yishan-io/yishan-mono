package service

import (
	"context"
	"os"

	"yishan/apps/cli/internal/workspace"
	"yishan/apps/cli/internal/workspace/worktree"
)

// removeClosePath tears down the worktree (and optionally its branch) via the
// worktree package, and reports whether the worktree is gone: that is
// irreversible even when deleting the branch fails. A directory that lost its
// git registration is treated as already gone (the leftover directory is
// deliberately not removed).
func removeClosePath(ctx context.Context, req workspace.ClosePathRequest) (bool, error) {
	exists, err := closePathExists(req.Path)
	if err != nil || !exists {
		return err == nil, err
	}
	removal := worktree.RemoveRequest{
		Path: req.Path, Branch: req.Branch, RemoveBranch: req.RemoveBranch,
		ForceWorktree: req.ForceWorktree, ForceBranch: req.ForceBranch,
	}
	plan, err := worktree.PrepareRemoval(ctx, removal)
	if err != nil {
		return false, err
	}
	if err := worktree.RemovePrepared(ctx, removal, plan); err != nil {
		return false, err
	}
	return true, worktree.RemovePreparedBranch(ctx, removal, plan)
}

// closePathExists reports whether path is a directory. A file in its place
// means the worktree is gone.
func closePathExists(path string) (bool, error) {
	info, err := os.Stat(path)
	if os.IsNotExist(err) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	return info.IsDir(), nil
}

// stopWorkspaceTerminals stops the workspace terminals and returns the failures.
func (s *Service) stopWorkspaceTerminals(ctx context.Context, workspaceID string) []error {
	if s.deps.Terminals == nil {
		return nil
	}
	return s.deps.Terminals.StopAllForWorkspace(ctx, workspaceID)
}

func (s *Service) removeFromMemory(workspaceID string) {
	if s.deps.Registry != nil {
		s.deps.Registry.Remove(workspaceID)
	}
}
