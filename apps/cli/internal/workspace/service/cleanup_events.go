package service

import (
	"context"
	"path/filepath"

	eventbus "yishan/apps/cli/internal/events"
	"yishan/apps/cli/internal/workspace"
	workspacestore "yishan/apps/cli/internal/workspace/store"

	"github.com/rs/zerolog/log"
)

// publishCleanupFailed tells the user about the first failure only: the
// workspace is gone from the lists, and the retries that follow are silent.
func (s *Service) publishCleanupFailed(
	ctx context.Context,
	item workspacestore.PendingCleanup,
	cleanupErr error,
	willRetry bool,
) {
	if s.deps.Events == nil || item.Attempts > 0 {
		return
	}
	s.deps.Events.Publish(eventbus.Event{
		Topic: eventbus.TopicWorkspaceCleanupFailed,
		Payload: workspace.CleanupFailedEvent{
			WorkspaceID: item.WorkspaceID, WorkspaceName: s.closingWorkspaceName(ctx, item),
			Message: cleanupErr.Error(), WillRetry: willRetry,
		},
	})
}

func (s *Service) publishProcessesLeft(ctx context.Context, item workspacestore.PendingCleanup, errs []error) {
	if len(errs) == 0 {
		return
	}
	messages := make([]string, 0, len(errs))
	for _, err := range errs {
		messages = append(messages, err.Error())
	}
	log.Warn().Strs("errors", messages).Str("workspaceId", item.WorkspaceID).Msg("closed workspace left processes")
	if s.deps.Events == nil || item.Attempts > 0 {
		return
	}
	s.deps.Events.Publish(eventbus.Event{
		Topic: eventbus.TopicWorkspaceProcessesLeft,
		Payload: workspace.ProcessesLeftEvent{
			WorkspaceID: item.WorkspaceID, WorkspaceName: s.closingWorkspaceName(ctx, item), Errors: messages,
		},
	})
}

// closingWorkspaceName falls back to the directory, which is named after the
// workspace.
func (s *Service) closingWorkspaceName(ctx context.Context, item workspacestore.PendingCleanup) string {
	if s.deps.WorkspaceStore != nil {
		record, err := s.deps.WorkspaceStore.Get(ctx, item.WorkspaceID)
		if err == nil && record.Name != nil && *record.Name != "" {
			return *record.Name
		}
	}
	return filepath.Base(item.Path)
}
