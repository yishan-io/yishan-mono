package service

import (
	"context"
	"strings"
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

func (s *Service) retryPendingCleanup(ctx context.Context, item workspacestore.PendingCleanup) {
	cleanupErr := s.RetryClose(ctx, item)
	if cleanupErr != nil {
		s.recordRetryFailure(item, cleanupErr)
		return
	}
	log.Info().Str("workspaceId", item.WorkspaceID).Str("path", item.Path).Msg("pending workspace cleanup completed")
}

func (s *Service) recordRetryFailure(item workspacestore.PendingCleanup, cleanupErr error) {
	if markErr := s.deps.CleanupStore.MarkFailure(item.WorkspaceID, cleanupErr); markErr != nil {
		log.Warn().
			Err(markErr).
			Str("workspaceId", item.WorkspaceID).
			Msg("failed to mark workspace cleanup retry failure")
	}
	log.Warn().
		Err(cleanupErr).
		Str("workspaceId", item.WorkspaceID).
		Str("path", item.Path).
		Msg("pending workspace cleanup retry failed")
}

func (s *Service) registerCleanup(req workspace.ClosePathRequest) error {
	if s.deps.CleanupStore == nil {
		return nil
	}
	return s.deps.CleanupStore.Add(workspacestore.PendingCleanup{
		WorkspaceID: req.WorkspaceID, Path: req.Path, Branch: req.Branch,
		RemoveBranch: req.RemoveBranch, ForceWorktree: req.ForceWorktree,
		ForceBranch: req.ForceBranch, PostHook: req.PostHook,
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
	if strings.TrimSpace(path) != "" {
		entry = entry.Str("path", path)
	}
	entry.Msg(message)
}
