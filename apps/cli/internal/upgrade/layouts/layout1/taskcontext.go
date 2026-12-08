package layout1

import (
	"fmt"
	"io/fs"
	"maps"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"

	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/platform/sqlite"
	"yishan/apps/cli/internal/upgrade/layouts"
)

// legacyTaskContextDirName is the directory of a 0.27 project context that
// held its tasks' contexts; legacyGlobalTasksDirName held those of tasks
// without a project, in contexts/.
const (
	legacyTaskContextDirName = "task-context"
	legacyGlobalTasksDirName = "local-tasks"
	// legacyDocumentLockName is the lock file 0.27 left in a task context.
	legacyDocumentLockName = ".local-task-document.lock"
)

// findLegacyTaskContexts lists the 0.27 task context directories of home,
// contexts/<project context>/task-context/<task id> and
// contexts/local-tasks/<task id>, one per task. A project context is one or
// more levels deep (a repo key holds a slash, an older one is a UUID), and
// may keep copies of task contexts deeper down, such as in an archive: the
// shallowest directory of a task is its context, and the copies stay.
func findLegacyTaskContexts(home string) ([]string, error) {
	contexts := filepath.Join(home, "contexts")
	if !layouts.Exists(contexts) {
		return nil, nil
	}
	shallowest := map[string]string{}
	err := filepath.WalkDir(contexts, func(path string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if !entry.IsDir() || path == contexts {
			return nil
		}
		global := filepath.Dir(path) == contexts && entry.Name() == legacyGlobalTasksDirName
		if !global && entry.Name() != legacyTaskContextDirName {
			return nil
		}
		taskDirs, err := os.ReadDir(path)
		if err != nil {
			return err
		}
		for _, taskDir := range taskDirs {
			dir := filepath.Join(path, taskDir.Name())
			if current, ok := shallowest[taskDir.Name()]; taskDir.IsDir() && (!ok || shallower(dir, current)) {
				shallowest[taskDir.Name()] = dir
			}
		}
		return filepath.SkipDir
	})
	if err != nil {
		return nil, fmt.Errorf("list task contexts: %w", err)
	}
	return slices.Sorted(maps.Values(shallowest)), nil
}

// shallower orders paths by depth, then by name.
func shallower(a, b string) bool {
	depthA, depthB := strings.Count(a, string(filepath.Separator)), strings.Count(b, string(filepath.Separator))
	return depthA < depthB || depthA == depthB && a < b
}

// moveTaskContexts moves each legacy task context to the task's context path
// in the data directory (taskContextPath). A directory of a task the
// database no longer has stays where it is, as does one whose new place is
// taken; the report says so.
func moveTaskContexts(home string, dirs []string, report layouts.Report) error {
	if len(dirs) == 0 {
		return nil
	}
	dataDir := filepath.Join(home, config.DataDirName)
	created, err := taskCreationTimes(dataDir)
	if err != nil {
		return err
	}
	moved := 0
	for _, dir := range dirs {
		taskID := filepath.Base(dir)
		createdAt, ok := created[taskID]
		if !ok {
			report.Warn("left the context of a task that no longer exists: %s", dir)
			continue
		}
		target, err := taskContextPath(dataDir, taskID, createdAt)
		if err != nil {
			report.Warn("left the context of task %s: %v", taskID, err)
			continue
		}
		if layouts.Exists(target) {
			report.Warn("left the context of task %s: %s already exists", taskID, target)
			continue
		}
		if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
			return fmt.Errorf("create %s: %w", filepath.Dir(target), err)
		}
		if err := os.Rename(dir, target); err != nil {
			return fmt.Errorf("move the context of task %s: %w", taskID, err)
		}
		_ = os.Remove(filepath.Join(target, legacyDocumentLockName)) // the backup keeps it
		removeIfEmpty(filepath.Dir(dir))
		moved++
	}
	report.Done("moved %d task contexts to %s", moved, filepath.Join(dataDir, tasksDirName))
	return nil
}

// taskCreationTimes reads every task's creation time from the database of
// dataDir.
func taskCreationTimes(dataDir string) (map[string]string, error) {
	created := map[string]string{}
	if !layouts.Exists(filepath.Join(dataDir, "yishan.db")) {
		return created, nil
	}
	database, err := sqlite.OpenReadOnly(dataDir)
	if err != nil {
		return nil, err
	}
	defer func() { _ = database.Close() }() // read-only
	rows, err := database.Query(`SELECT id, created_at FROM local_tasks`)
	if err != nil {
		return nil, fmt.Errorf("list tasks: %w", err)
	}
	defer func() { _ = rows.Close() }() // read-only
	for rows.Next() {
		var id, createdAt string
		if err := rows.Scan(&id, &createdAt); err != nil {
			return nil, fmt.Errorf("read task: %w", err)
		}
		created[id] = createdAt
	}
	return created, rows.Err()
}

// tasksDirName is the directory of the data directory that holds the task
// contexts in layout 1, grouped by the month each task was created in.
const tasksDirName = "tasks"

var monthPattern = regexp.MustCompile(`^\d{4}-(0[1-9]|1[0-2])`)

// taskContextPath is where layout 1 keeps a task's context:
// tasks/<YYYY-MM>/<task id> of the data directory. The creation time is a
// date, an SQLite datetime or an RFC 3339 time; all start with the month.
func taskContextPath(dataDir, taskID, createdAt string) (string, error) {
	if taskID == "" || taskID == "." || taskID == ".." || strings.ContainsAny(taskID, "/\\") {
		return "", fmt.Errorf("task id %q is not a directory name", taskID)
	}
	if !monthPattern.MatchString(createdAt) {
		return "", fmt.Errorf("task created at %q has no month", createdAt)
	}
	return filepath.Join(dataDir, tasksDirName, createdAt[:len("2006-01")], taskID), nil
}
