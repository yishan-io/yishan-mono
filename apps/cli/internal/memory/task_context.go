package memory

import (
	"path/filepath"
	"strings"

	"yishan/apps/cli/internal/memory/index"
)

// RegisterTaskContexts replaces the managed Local Task context registrations without reconciling the index.
func (s *Service) RegisterTaskContexts(refs []index.TaskContextRef) {
	s.registerTaskContexts(refs)
}

// ReplaceTaskContexts replaces registrations and purges indexed documents that are no longer authoritative.
func (s *Service) ReplaceTaskContexts(refs []index.TaskContextRef) error {
	s.registerTaskContexts(refs)
	return s.db.PurgeUnregisteredTaskContexts(refs)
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

// UpdateTaskContextTitle updates registered metadata and existing indexed rows for one Local Task.
func (s *Service) UpdateTaskContextTitle(taskID string, taskTitle string) error {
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
