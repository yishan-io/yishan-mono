// Package taskclient is the CLI side of the daemon's Local Task methods: it
// keeps every call inside one explicit project scope.
package taskclient

import (
	"fmt"

	"yishan/apps/cli/internal/localtask"
)

// Scope is the frozen project scope of one Local Task command. A nil
// ProjectID means the explicit global scope.
type Scope struct {
	ProjectID *string
}

// Describe renders the scope for messages.
func (s Scope) Describe() string {
	if s.ProjectID == nil {
		return "global"
	}
	return *s.ProjectID
}

// Contains reports whether task belongs to the scope.
func (s Scope) Contains(task localtask.Task) bool {
	if s.ProjectID == nil {
		return task.ProjectID == nil
	}
	return task.ProjectID != nil && *task.ProjectID == *s.ProjectID
}

// Filter drops tasks outside the scope. The daemon list and search filters
// tolerate a missing project ID (all projects), so a global scope must still
// be enforced here instead of trusting the wire filter.
func (s Scope) Filter(tasks []localtask.Task) []localtask.Task {
	scoped := make([]localtask.Task, 0, len(tasks))
	for _, task := range tasks {
		if s.Contains(task) {
			scoped = append(scoped, task)
		}
	}
	return scoped
}

// OutOfScopeError is returned for a task of another scope.
type OutOfScopeError struct {
	TaskID string
	Scope  Scope
}

func (e *OutOfScopeError) Error() string {
	return fmt.Sprintf("task %s does not belong to scope %s", e.TaskID, e.Scope.Describe())
}

// ListRequest is the CLI wire shape for list and search filters. A status
// slice is required because the daemon accepts the array form of the filter.
type ListRequest struct {
	ProjectID   *string  `json:"projectId,omitempty"`
	Status      []string `json:"status,omitempty"`
	Priority    string   `json:"priority,omitempty"`
	WorkspaceID string   `json:"workspaceId,omitempty"`
	Tags        []string `json:"tags,omitempty"`
}

// SearchRequest adds the free-text query to the shared list filters.
type SearchRequest struct {
	ListRequest
	Query string `json:"query"`
}
