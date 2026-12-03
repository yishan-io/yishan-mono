package service

import (
	"context"
	"errors"
	"fmt"

	"yishan/apps/cli/internal/workspace"
	"yishan/apps/cli/internal/workspace/hooks"
	workspacestore "yishan/apps/cli/internal/workspace/store"

	"github.com/rs/zerolog/log"
)

// runCleanup runs one queued cleanup, for the close that queued it and for
// every retry. Cleanups of one workspace never overlap. A failed cleanup stays
// in the queue and its workspace stays closing.
func (s *Service) runCleanup(ctx context.Context, item workspacestore.PendingCleanup) {
	if !s.claimCleanup(item.WorkspaceID) {
		return
	}
	defer s.releaseCleanup(item.WorkspaceID)

	finished, err := s.cleanUp(ctx, item)
	if ctx.Err() != nil {
		return // The daemon is stopping; the next start retries.
	}
	if err == nil {
		log.Info().Str("workspaceId", item.WorkspaceID).Str("path", item.Path).Msg("workspace cleanup completed")
		return
	}
	log.Warn().Err(err).Str("workspaceId", item.WorkspaceID).Str("path", item.Path).Msg("workspace cleanup failed")
	s.publishCleanupFailed(ctx, item, err, !finished)
	if markErr := s.markCleanupFailure(item.WorkspaceID, err); markErr != nil {
		log.Warn().Err(markErr).Str("workspaceId", item.WorkspaceID).Msg("failed to record workspace cleanup failure")
	}
}

func (s *Service) claimCleanup(workspaceID string) bool {
	s.cleanupMu.Lock()
	defer s.cleanupMu.Unlock()
	if _, isRunning := s.runningCleanups[workspaceID]; isRunning {
		return false
	}
	s.runningCleanups[workspaceID] = struct{}{}
	return true
}

func (s *Service) releaseCleanup(workspaceID string) {
	s.cleanupMu.Lock()
	defer s.cleanupMu.Unlock()
	delete(s.runningCleanups, workspaceID)
}

// cleanUp stops everything that runs in the workspace and removes its worktree.
// It reports whether the cleanup is finished: an error after the worktree is
// gone (its branch remains) still finishes.
func (s *Service) cleanUp(ctx context.Context, item workspacestore.PendingCleanup) (bool, error) {
	s.publishProcessesLeft(ctx, item, s.stopWorkspaceTerminals(item.WorkspaceID))
	handle, err := s.beginAgentCleanup(ctx, item.WorkspaceID)
	s.scanClosingTokenUsage(item.WorkspaceID)
	if err == nil {
		err = s.summarizeClosingAgents(ctx, item)
	}
	// Agents and terminals start only in an open workspace, so none can start
	// any more, even if this attempt fails.
	s.removeFromMemory(item.WorkspaceID)
	s.notifyWorkspaceAvailabilityChanged()
	isRemoved := false
	if err == nil {
		isRemoved, err = s.removeClosingWorktree(ctx, item)
	}
	if !isRemoved {
		s.abortAgentCleanup(handle) // The next attempt begins its own.
		return false, err
	}
	s.commitAgentCleanup(handle)
	finishErr := s.finishCleanup(ctx, item.WorkspaceID)
	return finishErr == nil, errors.Join(err, finishErr)
}

// scanClosingTokenUsage needs the open workspace to attribute its usage.
func (s *Service) scanClosingTokenUsage(workspaceID string) {
	if s.deps.TokenUsage == nil || s.deps.Registry == nil {
		return
	}
	if _, isOpen := s.deps.Registry.Get(workspaceID); isOpen {
		s.deps.TokenUsage.ScanNow("close")
	}
}

func (s *Service) removeClosingWorktree(ctx context.Context, item workspacestore.PendingCleanup) (bool, error) {
	if s.isPathReused(item) {
		return true, nil
	}
	if err := s.runPostHook(ctx, item); err != nil {
		return false, err
	}
	return removeClosePath(ctx, workspace.ClosePathRequest{
		WorkspaceID: item.WorkspaceID, Path: item.Path, Branch: item.Branch, RemoveBranch: item.RemoveBranch,
		ForceWorktree: item.ForceWorktree, ForceBranch: item.ForceBranch,
	})
}

// isPathReused reports whether another workspace now lives at the path: the
// worktree this cleanup is for is gone, and the new one must survive.
func (s *Service) isPathReused(item workspacestore.PendingCleanup) bool {
	if s.deps.Registry == nil {
		return false
	}
	ws, isOpen := s.deps.Registry.GetByPath(item.Path)
	return isOpen && ws.ID != item.WorkspaceID
}

// runPostHook runs the hook once: a failed hook does not keep the worktree, and
// a retry does not run it again.
func (s *Service) runPostHook(ctx context.Context, item workspacestore.PendingCleanup) error {
	if item.PostHook == "" {
		return nil
	}
	exists, err := closePathExists(item.Path)
	if err != nil || !exists {
		return err
	}
	result, err := hooks.Run(ctx, hooks.Request{
		Command: item.PostHook, WorkspaceID: item.WorkspaceID, WorkspacePath: item.Path, HookName: "post",
	})
	if ctx.Err() != nil {
		return ctx.Err()
	}
	if err != nil || result.Error != "" {
		log.Warn().Err(err).Str("workspaceId", item.WorkspaceID).Str("hookError", result.Error).Msg("post hook failed")
	}
	if s.deps.CleanupStore == nil {
		return nil
	}
	if err := s.deps.CleanupStore.ClearPostHook(ctx, item.WorkspaceID); err != nil {
		return fmt.Errorf("record post hook: %w", err)
	}
	return nil
}

func (s *Service) finishCleanup(ctx context.Context, workspaceID string) error {
	s.clearAgentUsage(workspaceID)
	if s.deps.CleanupStore == nil {
		return s.MarkClosed(ctx, workspaceID)
	}
	if err := s.deps.CleanupStore.FinishClose(ctx, workspaceID); err != nil {
		return fmt.Errorf("finish workspace close: %w", err)
	}
	return nil
}

func (s *Service) notifyWorkspaceAvailabilityChanged() {
	if s.deps.WorkspaceAvailabilityChanged != nil {
		s.deps.WorkspaceAvailabilityChanged()
	}
}

func (s *Service) beginAgentCleanup(ctx context.Context, workspaceID string) (AgentCleanup, error) {
	if s.deps.BeginAgentCleanup == nil {
		return nil, nil
	}
	return s.deps.BeginAgentCleanup(ctx, workspaceID)
}

func (s *Service) abortAgentCleanup(handle AgentCleanup) {
	if handle != nil {
		handle.Abort()
	}
}

func (s *Service) commitAgentCleanup(handle AgentCleanup) {
	if handle != nil {
		handle.Commit()
	}
}
