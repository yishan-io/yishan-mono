package localtask

import (
	"fmt"
	"path/filepath"
	"strings"

	"yishan/apps/cli/internal/platform/config"
)

// ContextWorkspace supplies an authoritative local workspace path for context resolution.
type ContextWorkspace struct {
	ID           string
	ProjectID    string
	WorktreePath string
}

// ResolveProjectContextPath resolves a task's context directory through the
// canonical project context linked from a local workspace.
func ResolveProjectContextPath(worktreePath string, taskID string) (string, error) {
	if worktreePath == "" || !isSafeContextTaskID(taskID) {
		return "", ErrInvalidTask
	}
	contextRoot, err := filepath.EvalSymlinks(filepath.Join(worktreePath, config.ContextDirName()))
	if err != nil {
		return "", fmt.Errorf("resolve project context root: %w", err)
	}
	return filepath.Join(contextRoot, "task-context", taskID), nil
}

// ResolveTaskContextPath resolves a task context from authoritative local workspace paths.
func ResolveTaskContextPath(task Task, workspaces []ContextWorkspace) (string, error) {
	if task.ProjectID == nil {
		return ResolveDefaultGlobalContextPath(task.ID)
	}
	for _, workspace := range workspaces {
		workspaceKey := workspace.ProjectID
		if task.ProjectKind != nil && *task.ProjectKind == ProjectKindFolder {
			workspaceKey = workspace.ID
		}
		if workspaceKey != *task.ProjectID {
			continue
		}
		directory, err := ResolveProjectContextPath(workspace.WorktreePath, task.ID)
		if err == nil {
			return directory, nil
		}
	}
	return "", ErrContextUnavailable
}

// ResolveGlobalContextPath resolves the context directory for a task without
// a project, under the given Yishan home.
func ResolveGlobalContextPath(yishanHome string, taskID string) (string, error) {
	if yishanHome == "" || !isSafeContextTaskID(taskID) {
		return "", ErrInvalidTask
	}
	return filepath.Join(yishanHome, "contexts", "local-tasks", taskID), nil
}

// ResolveDefaultGlobalContextPath resolves the context directory under the Yishan home.
func ResolveDefaultGlobalContextPath(taskID string) (string, error) {
	yishanHome, err := config.HomeDir()
	if err != nil {
		return "", fmt.Errorf("resolve yishan home directory: %w", err)
	}
	return ResolveGlobalContextPath(yishanHome, taskID)
}

func isSafeContextTaskID(taskID string) bool {
	return taskID != "" && taskID != "." && taskID != ".." && !strings.ContainsAny(taskID, "/\\")
}
