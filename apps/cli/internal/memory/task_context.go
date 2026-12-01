package memory

import (
	"context"
	"fmt"
	"path/filepath"
	"strings"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/memory/index"
)

// RegisterTaskContexts replaces the managed Local Task context registrations without reconciling the index.
func (s *Service) RegisterTaskContexts(refs []index.TaskContextRef) {
	s.registerTaskContexts(refs)
}

// TaskContextSource lists the task document roots that the index can use.
type TaskContextSource interface {
	ListTaskContexts(ctx context.Context) ([]index.TaskContextRef, error)
}

// SyncTaskContexts refreshes registrations and purges documents outside those roots.
func (s *Service) SyncTaskContexts(ctx context.Context, source TaskContextSource) error {
	if s == nil || source == nil {
		return nil
	}
	refs, err := source.ListTaskContexts(ctx)
	if err != nil {
		return fmt.Errorf("list context roots: %w", err)
	}
	s.registerTaskContexts(refs)
	if err := s.db.PurgeUnregisteredTaskContexts(refs); err != nil {
		return fmt.Errorf("replace task context registrations: %w", err)
	}
	return nil
}

// RefreshTaskContexts syncs after a task or workspace change and logs any failure.
func (s *Service) RefreshTaskContexts(ctx context.Context, source TaskContextSource) {
	if err := s.SyncTaskContexts(ctx, source); err != nil {
		log.Warn().Err(err).Msg("failed to refresh Local Task context registrations")
	}
}

// RefreshTaskContextTitle refreshes registrations before updating the indexed title.
func (s *Service) RefreshTaskContextTitle(ctx context.Context, source TaskContextSource, taskID, taskTitle string) {
	s.RefreshTaskContexts(ctx, source)
	if s == nil {
		return
	}
	if err := s.updateTaskContextTitle(taskID, taskTitle); err != nil {
		log.Warn().Err(err).Str("taskId", taskID).Msg("failed to update indexed Local Task title")
	}
}

func (s *Service) registerTaskContexts(refs []index.TaskContextRef) {
	s.taskContextsMu.Lock()
	defer s.taskContextsMu.Unlock()
	s.taskContexts = make(map[string]index.TaskContextRef, len(refs))
	for _, ref := range refs {
		root := index.CanonicalTaskContextRoot(ref.Directory)
		ref.Directory = root
		s.taskContexts[root] = ref
	}
}

// updateTaskContextTitle updates registered metadata and indexed rows for one Local Task.
func (s *Service) updateTaskContextTitle(taskID string, taskTitle string) error {
	s.taskContextsMu.Lock()
	for root, ref := range s.taskContexts {
		if ref.TaskID == taskID {
			ref.TaskTitle = taskTitle
			s.taskContexts[root] = ref
		}
	}
	s.taskContextsMu.Unlock()
	return s.db.UpdateTaskContextTitle(taskID, taskTitle)
}

func (s *Service) findTaskContext(path string) (index.TaskContextRef, string, bool) {
	s.taskContextsMu.RLock()
	defer s.taskContextsMu.RUnlock()
	for root, ref := range s.taskContexts {
		if documentType, ok := index.IsSupportedTaskContextPath(path, root); ok {
			return ref, documentType, true
		}
	}
	return index.TaskContextRef{}, "", false
}

func (s *Service) isManagedTaskContextPath(path string) bool {
	path = index.CanonicalTaskContextRoot(path)
	s.taskContextsMu.RLock()
	defer s.taskContextsMu.RUnlock()
	for root := range s.taskContexts {
		relative, err := filepath.Rel(root, path)
		if err == nil && relative != "." && relative != ".." && !filepath.IsAbs(relative) &&
			!strings.HasPrefix(relative, ".."+string(filepath.Separator)) {
			return true
		}
	}
	return false
}
