package layouttest

import (
	"fmt"
	"testing"

	"yishan/apps/cli/internal/platform/sqlite"
)

// legacySchema holds the tables and columns the layout steps read, as 0.27
// and 0.28 had them. The steps must not need more of the database.
const legacySchema = `
CREATE TABLE projects (id TEXT PRIMARY KEY, organization_id TEXT, name TEXT NOT NULL);
CREATE TABLE workspaces (id TEXT PRIMARY KEY, project_id TEXT, node_id TEXT, branch TEXT, local_path TEXT,
	created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE local_tasks (id TEXT PRIMARY KEY, project_id TEXT, title TEXT NOT NULL, status TEXT NOT NULL,
	priority TEXT NOT NULL, created_at TEXT NOT NULL);`

// WriteDatabase writes the Yishan database of a home in dir: project p1,
// three tasks, and one workspace of p1 per path.
func WriteDatabase(t *testing.T, dir string, workspaces ...string) {
	t.Helper()
	database, err := sqlite.Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = database.Close() }()
	if _, err := database.Exec(legacySchema); err != nil {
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
