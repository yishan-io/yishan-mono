package localtask

import (
	"context"
	"fmt"
	"strings"
)

// KeyAllocationRequest identifies the local task whose display key is reserved.
type KeyAllocationRequest struct {
	TaskID         string
	ProjectID      *string
	OrganizationID *string
	ProjectKind    *ProjectKind
}

// KeyAllocator reserves display keys for Local Tasks.
type KeyAllocator interface {
	AllocateTaskKey(context.Context, KeyAllocationRequest) (string, error)
}

// KeyAllocationError reports why a required task-key reservation failed.
type KeyAllocationError struct{ Cause error }

// Error describes the action needed to create a Local Task.
func (err *KeyAllocationError) Error() string {
	return "reserve Local Task key: " + err.Cause.Error()
}

// Unwrap exposes the allocation failure for errors.Is and errors.As.
func (err *KeyAllocationError) Unwrap() error { return err.Cause }

func (s *Service) allocateTaskKey(ctx context.Context, task Task) (*string, error) {
	if s.deps.KeyAllocator == nil {
		return nil, &KeyAllocationError{Cause: ErrKeyAllocationUnavailable}
	}
	key, err := s.deps.KeyAllocator.AllocateTaskKey(ctx, KeyAllocationRequest{
		TaskID: task.ID, ProjectID: task.ProjectID, OrganizationID: task.OrganizationID, ProjectKind: task.ProjectKind,
	})
	if err != nil {
		return nil, &KeyAllocationError{Cause: err}
	}
	if strings.TrimSpace(key) == "" {
		return nil, &KeyAllocationError{Cause: fmt.Errorf("%w: empty key response", ErrKeyAllocationUnavailable)}
	}
	return &key, nil
}

// PersonalKeyScope is the counter scope of personal (PERS-n) task keys.
const PersonalKeyScope = "personal"

// ProjectKeyScope is the counter scope of one project's task keys.
func ProjectKeyScope(projectID string) string { return "project:" + projectID }

// TaskKeyCounter reserves the next key in a scope.
type TaskKeyCounter interface {
	Allocate(ctx context.Context, scope, prefix string) (string, error)
}

// personalTaskKeyPrefix is the prefix of keys for tasks without a project.
const personalTaskKeyPrefix = "PERS"

// TaskPrefixes resolves (and for legacy projects assigns) a project's prefix.
type TaskPrefixes interface {
	TaskPrefix(ctx context.Context, projectID string) (string, bool, error)
}

// localKeyAllocator hands out Local Task keys from this daemon's counters:
// "<project prefix>-n" for project tasks, "PERS-n" for everything else
// (no project, a folder project, or a project that no longer exists).
type localKeyAllocator struct {
	projects TaskPrefixes
	keys     TaskKeyCounter
}

func NewLocalKeyAllocator(projects TaskPrefixes, keys TaskKeyCounter) KeyAllocator {
	return &localKeyAllocator{projects: projects, keys: keys}
}

func (allocator *localKeyAllocator) AllocateTaskKey(
	ctx context.Context,
	request KeyAllocationRequest,
) (string, error) {
	if err := ctx.Err(); err != nil {
		return "", err
	}
	if request.ProjectID == nil || (request.ProjectKind != nil && *request.ProjectKind == ProjectKindFolder) {
		return allocator.keys.Allocate(ctx, PersonalKeyScope, personalTaskKeyPrefix)
	}
	prefix, found, err := allocator.projects.TaskPrefix(ctx, *request.ProjectID)
	if err != nil {
		return "", fmt.Errorf("resolve task prefix for project %q: %w", *request.ProjectID, err)
	}
	if !found {
		return allocator.keys.Allocate(ctx, PersonalKeyScope, personalTaskKeyPrefix)
	}
	return allocator.keys.Allocate(ctx, ProjectKeyScope(*request.ProjectID), prefix)
}
