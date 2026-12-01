package localtask

import (
	"context"
	"fmt"
)

// PersonalKeyScope is the counter scope of personal (PERS-n) task keys.
const PersonalKeyScope = "personal"

// ProjectKeyScope is the counter scope of one project's task keys.
func ProjectKeyScope(projectID string) string { return "project:" + projectID }

// personalTaskKeyPrefix is the prefix of keys for tasks without a project.
const personalTaskKeyPrefix = "PERS"

// TaskPrefixes resolves (and for legacy projects assigns) a project's prefix.
type TaskPrefixes interface {
	TaskPrefix(ctx context.Context, projectID string) (string, bool, error)
}

// KeyAllocationError reports why a required task-key reservation failed.
type KeyAllocationError struct{ Cause error }

// Error describes the action needed to create a Local Task.
func (err *KeyAllocationError) Error() string {
	return "reserve Local Task key: " + err.Cause.Error()
}

// Unwrap exposes the allocation failure for errors.Is and errors.As.
func (err *KeyAllocationError) Unwrap() error { return err.Cause }

// allocateTaskKey reserves the next display key for task from the local
// counters: "<project prefix>-n" for project tasks, "PERS-n" for everything
// else (no project, a folder project, or a project that no longer exists).
func (s *Service) allocateTaskKey(ctx context.Context, task Task) (*string, error) {
	scope, prefix, err := s.taskKeyScope(ctx, task)
	if err != nil {
		return nil, &KeyAllocationError{Cause: err}
	}
	key, err := s.deps.TaskStore.NextTaskKey(ctx, scope, prefix)
	if err != nil {
		return nil, &KeyAllocationError{Cause: err}
	}
	return &key, nil
}

func (s *Service) taskKeyScope(ctx context.Context, task Task) (string, string, error) {
	if task.ProjectID == nil || (task.ProjectKind != nil && *task.ProjectKind == ProjectKindFolder) {
		return PersonalKeyScope, personalTaskKeyPrefix, nil
	}
	prefix, found, err := s.deps.TaskPrefixes.TaskPrefix(ctx, *task.ProjectID)
	if err != nil {
		return "", "", fmt.Errorf("resolve task prefix for project %q: %w", *task.ProjectID, err)
	}
	if !found {
		return PersonalKeyScope, personalTaskKeyPrefix, nil
	}
	return ProjectKeyScope(*task.ProjectID), prefix, nil
}
