package localtask

import (
	"context"
	"fmt"

)

// PersonalTaskKeyScope is the counter scope of personal (PERS-n) task keys.
const PersonalTaskKeyScope = "personal"

// ProjectTaskKeyScope is the counter scope of one project's task keys.
func ProjectTaskKeyScope(projectID string) string { return "project:" + projectID }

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
		return allocator.keys.Allocate(ctx, PersonalTaskKeyScope, personalTaskKeyPrefix)
	}
	prefix, found, err := allocator.projects.TaskPrefix(ctx, *request.ProjectID)
	if err != nil {
		return "", fmt.Errorf("resolve task prefix for project %q: %w", *request.ProjectID, err)
	}
	if !found {
		return allocator.keys.Allocate(ctx, PersonalTaskKeyScope, personalTaskKeyPrefix)
	}
	return allocator.keys.Allocate(ctx, ProjectTaskKeyScope(*request.ProjectID), prefix)
}
