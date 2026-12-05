package localtask

import (
	"fmt"
	"path/filepath"
	"regexp"
	"strings"

	"yishan/apps/cli/internal/platform/config"
)

// TasksDirName is the directory of the data directory that holds every Local
// Task's context, grouped by the month the task was created in.
const TasksDirName = "tasks"

var monthPattern = regexp.MustCompile(`^\d{4}-(0[1-9]|1[0-2])`)

// ContextPath is a task's context directory under dataDir:
// tasks/<YYYY-MM>/<task id>, the month being the one the task was created in.
// It depends on the task alone, never on a project or a workspace, so a task
// keeps its context when its project turns context off or has no workspace.
func ContextPath(dataDir string, task Task) (string, error) {
	if dataDir == "" || !isSafeContextTaskID(task.ID) {
		return "", ErrInvalidTask
	}
	month, err := contextMonth(task.CreatedAt)
	if err != nil {
		return "", err
	}
	return filepath.Join(dataDir, TasksDirName, month, task.ID), nil
}

// DefaultContextPath is a task's context directory in the Yishan home's data
// directory.
func DefaultContextPath(task Task) (string, error) {
	dataDir, err := config.DataDir()
	if err != nil {
		return "", fmt.Errorf("resolve yishan data directory: %w", err)
	}
	return ContextPath(dataDir, task)
}

// contextMonth is the YYYY-MM that starts a stored creation time. Tasks carry
// it as a date, an SQLite datetime or an RFC 3339 time; all start with the
// month, and the stored value never changes, so neither does the path.
func contextMonth(createdAt string) (string, error) {
	if !monthPattern.MatchString(createdAt) {
		return "", fmt.Errorf("task created at %q: %w", createdAt, ErrInvalidTask)
	}
	return createdAt[:len("2006-01")], nil
}

func isSafeContextTaskID(taskID string) bool {
	return taskID != "" && taskID != "." && taskID != ".." && !strings.ContainsAny(taskID, "/\\")
}
