// Package layouttest holds the fixtures the tests of the layout steps share:
// files of sample homes, a database of an older home and a report that
// records what a step did. It is imported by tests only.
package layouttest

import (
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"testing"
	"time"

	"yishan/apps/cli/internal/platform/sqlite"
)

// Time dates the upgrades of the tests.
var Time = time.Date(2026, 12, 5, 15, 30, 0, 0, time.UTC)

// WriteFile writes content to path, creating its directories.
func WriteFile(t *testing.T, path, content string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
}

// ReadFile returns the content of path.
func ReadFile(t *testing.T, path string) string {
	t.Helper()
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

// AssertMissing fails when path exists.
func AssertMissing(t *testing.T, path string) {
	t.Helper()
	if _, err := os.Lstat(path); !os.IsNotExist(err) {
		t.Fatalf("%s exists (err %v), want it gone", path, err)
	}
}

// UserHome makes a user home for the test, so ~/.yishan is the default
// Yishan home, and returns it with symlinks resolved.
func UserHome(t *testing.T) string {
	t.Helper()
	userHome, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Setenv("HOME", userHome)
	t.Setenv("USERPROFILE", userHome)
	return userHome
}

// Snapshot reads every file under root outside the backups/ directories.
func Snapshot(t *testing.T, root string) map[string]string {
	t.Helper()
	files := map[string]string{}
	err := filepath.WalkDir(root, func(path string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		rel, _ := filepath.Rel(root, path)
		if entry.IsDir() && entry.Name() == "backups" {
			return filepath.SkipDir
		}
		switch {
		case entry.Type()&fs.ModeSymlink != 0:
			target, _ := os.Readlink(path)
			files[rel] = "link: " + target
		case !entry.IsDir():
			files[rel] = ReadFile(t, path)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return files
}

// WriteDatabase writes the database of a home in dir: project p1, three
// tasks, and one workspace of p1 per path.
func WriteDatabase(t *testing.T, dir string, workspaces ...string) {
	t.Helper()
	database, err := sqlite.Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = database.Close() }()
	if err := sqlite.Migrate(database); err != nil {
		t.Fatal(err)
	}
	project := `INSERT INTO projects (id, organization_id, name) VALUES ('p1', 'o1', 'app')`
	if _, err := database.Exec(project); err != nil {
		t.Fatal(err)
	}
	tasks := `INSERT INTO local_tasks (id, project_id, title, status, priority, created_at) VALUES
		('t1', 'p1', 'Project task', 'new', 'medium', '2026-06-16'),
		('t2', NULL, 'Own task', 'new', 'medium', '2026-11-02 10:00:00'),
		('t3', 'p1', 'Older project task', 'new', 'medium', '2026-12-01T08:00:00Z')`
	if _, err := database.Exec(tasks); err != nil {
		t.Fatal(err)
	}
	for i, path := range workspaces {
		if _, err := database.Exec(`INSERT INTO workspaces (id, project_id, node_id, branch, local_path)
			VALUES (?, 'p1', 'n1', ?, ?)`, fmt.Sprintf("w%d", i), fmt.Sprintf("b%d", i), path); err != nil {
			t.Fatal(err)
		}
	}
}

// AddProject adds a project to the database in dataDir.
func AddProject(t *testing.T, dataDir, projectID string) {
	t.Helper()
	database, err := sqlite.Open(dataDir)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = database.Close() }()
	if _, err := database.Exec(`INSERT INTO projects (id, organization_id, name) VALUES (?, 'o1', ?)`,
		projectID, projectID); err != nil {
		t.Fatal(err)
	}
}

// Report records what a step reports.
type Report struct {
	DoneLines []string
	WarnLines []string
	FailLines []string
}

func (r *Report) Done(format string, args ...any) {
	r.DoneLines = append(r.DoneLines, fmt.Sprintf(format, args...))
}

func (r *Report) Warn(format string, args ...any) {
	r.WarnLines = append(r.WarnLines, fmt.Sprintf(format, args...))
}

func (r *Report) Fail(format string, args ...any) {
	r.FailLines = append(r.FailLines, fmt.Sprintf(format, args...))
}
