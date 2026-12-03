package service

import (
	"context"
	"errors"
	"time"

	"yishan/apps/cli/internal/workspace"
	workspacestore "yishan/apps/cli/internal/workspace/store"

	"github.com/rs/zerolog/log"
)

const cleanupRetryInterval = 15 * time.Minute

// startCleanupRetry retries pending cleanups once at startup and then on each tick.
func (s *Service) startCleanupRetry(ctx context.Context) {
	if s.deps.CleanupStore == nil {
		return
	}
	go func() {
		s.retryPendingCleanups(ctx)
		ticker := time.NewTicker(cleanupRetryInterval)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				s.retryPendingCleanups(ctx)
			}
		}
	}()
}

func (s *Service) retryPendingCleanups(ctx context.Context) {
	items, err := s.deps.CleanupStore.List()
	if err != nil {
		log.Warn().Err(err).Msg("failed to list pending workspace cleanups")
		return
	}
	for _, item := range items {
		if ctx.Err() != nil {
			return
		}
		s.retryPendingCleanup(ctx, item)
	}
}

// isRestoredWorkspace reports whether the entry was left by an older daemon,
// which made a workspace active again after a failed close. The user kept
// working in it, so it must not be removed.
func (s *Service) isRestoredWorkspace(ctx context.Context, workspaceID string) (bool, error) {
	if s.deps.WorkspaceStore == nil {
		return false, nil
	}
	record, err := s.deps.WorkspaceStore.Get(ctx, workspaceID)
	if errors.Is(err, workspace.ErrNotFound) {
		return false, nil
	}
	return record.Status == workspace.StatusActive, err
}

func (s *Service) retryPendingCleanup(ctx context.Context, item workspacestore.PendingCleanup) {
	isRestored, err := s.isRestoredWorkspace(ctx, item.WorkspaceID)
	if err != nil {
		log.Warn().Err(err).Str("workspaceId", item.WorkspaceID).Msg("failed to check a pending workspace cleanup")
		return
	}
	if !isRestored {
		s.runCleanup(ctx, item)
		return
	}
	if err := s.removeCleanup(item.WorkspaceID); err != nil {
		log.Warn().
			Err(err).
			Str("workspaceId", item.WorkspaceID).
			Msg("failed to drop the cleanup of an active workspace")
	}
}

func (s *Service) registerCleanup(req workspace.ClosePathRequest) error {
	if s.deps.CleanupStore == nil {
		return nil
	}
	return s.deps.CleanupStore.Add(workspacestore.PendingCleanup{
		WorkspaceID: req.WorkspaceID, Path: req.Path, Branch: req.Branch,
		RemoveBranch: req.RemoveBranch, ForceWorktree: req.ForceWorktree,
		ForceBranch: req.ForceBranch,
	})
}

func (s *Service) removeCleanup(workspaceID string) error {
	if s.deps.CleanupStore == nil {
		return nil
	}
	return s.deps.CleanupStore.Remove(workspaceID)
}

func (s *Service) markCleanupFailure(workspaceID string, cleanupErr error) error {
	if s.deps.CleanupStore == nil {
		return nil
	}
	return s.deps.CleanupStore.MarkFailure(workspaceID, cleanupErr)
}

func warnCreateCleanup(workspaceID, path, message string, err error) {
	entry := log.Warn().Err(err).Str("workspaceId", workspaceID)
	if path != "" {
		entry = entry.Str("path", path)
	}
	entry.Msg(message)
}
