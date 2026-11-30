package sqlite

import (
	"database/sql"
	"strconv"
	"strings"
	"testing"
)

func TestMigrate_028MovesVisibilityAndOrderOntoRows(t *testing.T) {
	database, err := Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	applyMigrationsBefore(t, database, "028")
	seedPre028Preferences(t, database)

	if err := Migrate(database); err != nil {
		t.Fatalf("migrate through 028: %v", err)
	}

	assertProjectColumns(t, database, map[string]string{
		// p2 is not in org-a's filter; the deleted project in the filter is ignored.
		"p1": "0|1", "p2": "1|", "p3": "0|0",
		// org-b has no filter and no order.
		"q1": "0|",
	})
	assertWorkspaceOrder(t, database, map[string]string{"w1": "1", "w2": "0", "w3": ""})
	var filterRows int
	if err := database.QueryRow(`SELECT count(*) FROM preferences WHERE key = 'project.filter'`).
		Scan(&filterRows); err != nil {
		t.Fatalf("count filter rows: %v", err)
	}
	if filterRows != 0 {
		t.Fatalf("project.filter rows = %d, want 0", filterRows)
	}
	var navigator string
	if err := database.QueryRow(`SELECT value FROM preferences WHERE key = 'project.navigator' AND scope = 'org-a'`).
		Scan(&navigator); err != nil {
		t.Fatalf("read navigator: %v", err)
	}
	if navigator != `{"version":1,"by_project":{"foldedProjectIds":["p2"]}}` {
		t.Fatalf("navigator = %s, want only the fold state", navigator)
	}
}

func applyMigrationsBefore(t *testing.T, database *sql.DB, prefix string) {
	t.Helper()
	if _, err := database.Exec(`CREATE TABLE IF NOT EXISTS _migrations (
		name TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (datetime('now')))`); err != nil {
		t.Fatalf("create migration table: %v", err)
	}
	names, err := migrationNames()
	if err != nil {
		t.Fatalf("list migrations: %v", err)
	}
	for _, name := range names {
		if name >= prefix {
			break
		}
		if err := applyMigration(database, name); err != nil {
			t.Fatalf("apply %s: %v", name, err)
		}
	}
}

func seedPre028Preferences(t *testing.T, database *sql.DB) {
	t.Helper()
	statements := []string{
		`INSERT INTO projects (id, organization_id, name, created_at) VALUES
			('p1', 'org-a', 'One', '2026-01-01'), ('p2', 'org-a', 'Two', '2026-01-02'),
			('p3', 'org-a', 'Three', '2026-01-03'), ('q1', 'org-b', 'Other', '2026-01-01')`,
		`INSERT INTO workspaces (id, organization_id, project_id, node_id, kind, branch, local_path) VALUES
			('w1', 'org-a', 'p1', 'node', 'worktree', 'b1', '/w1'), ('w2', 'org-a', 'p1', 'node', 'worktree', 'b2', ` +
			`'/w2'),
			('w3', 'org-a', 'p1', 'node', 'worktree', 'b3', '/w3')`,
		`INSERT INTO preferences (scope, key, value) VALUES
			('org-a', 'project.filter', '{"isInitialized":true,"displayProjectIds":["p1","p3","deleted"]}'),
			('org-a', 'project.navigator', ` +
			`'{"version":1,"by_project":{"projectOrderIds":["p3","p1"],"foldedProjectIds":["p2"]},` +
			`"workspaceOrderByParentId":{"p1":["w2","w1"]}}'),
			('org-b', 'project.filter', '{"isInitialized":true}'),
			('org-b', 'task.filter', 'not json')`,
	}
	for _, statement := range statements {
		if _, err := database.Exec(statement); err != nil {
			t.Fatalf("seed: %v", err)
		}
	}
}

func assertProjectColumns(t *testing.T, database *sql.DB, want map[string]string) {
	t.Helper()
	for id, expected := range want {
		var hidden int
		var sortOrder sql.NullInt64
		if err := database.QueryRow(`SELECT hidden, sort_order FROM projects WHERE id = ?`, id).
			Scan(&hidden, &sortOrder); err != nil {
			t.Fatalf("read project %s: %v", id, err)
		}
		got := strings.Join([]string{strconv.Itoa(hidden), nullableInt(sortOrder)}, "|")
		if got != expected {
			t.Fatalf("project %s hidden|sort_order = %s, want %s", id, got, expected)
		}
	}
}

func assertWorkspaceOrder(t *testing.T, database *sql.DB, want map[string]string) {
	t.Helper()
	for id, expected := range want {
		var sortOrder sql.NullInt64
		if err := database.QueryRow(`SELECT sort_order FROM workspaces WHERE id = ?`, id).Scan(&sortOrder); err != nil {
			t.Fatalf("read workspace %s: %v", id, err)
		}
		if got := nullableInt(sortOrder); got != expected {
			t.Fatalf("workspace %s sort_order = %q, want %q", id, got, expected)
		}
	}
}

func nullableInt(value sql.NullInt64) string {
	if !value.Valid {
		return ""
	}
	return strconv.FormatInt(value.Int64, 10)
}
