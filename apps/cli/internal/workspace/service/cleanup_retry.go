package service

import (
	"context"
	"time"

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

func (s *Service) retryPendingCleanup(ctx context.Context, item workspacestore.PendingWorkspaceCleanup) {
	cleanupErr := s.RetryClose(ctx, CleanupRequest{
		WorkspaceID: item.WorkspaceID, Path: item.Path, Branch: item.Branch, RemoveBranch: item.RemoveBranch,
		ForceWorktree: item.ForceWorktree, ForceBranch: item.ForceBranch, PostHook: item.PostHook,
		AgentSummaryDone: item.AgentSummaryDone,
	})
	if cleanupErr != nil {
		s.recordRetryFailure(item, cleanupErr)
		return
	}
	log.Info().Str("workspaceId", item.WorkspaceID).Str("path", item.Path).Msg("pending workspace cleanup completed")
}

func (s *Service) recordRetryFailure(item workspacestore.PendingWorkspaceCleanup, cleanupErr error) {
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
