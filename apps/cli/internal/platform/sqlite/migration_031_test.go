package sqlite

import "testing"

func TestMigrate_031NamesEveryWorkspace(t *testing.T) {
	database, err := Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	applyMigrationsBefore(t, database, "031")
	if _, err := database.Exec(`INSERT INTO workspaces (id, node_id, kind, branch, local_path, name) VALUES
		('local', 'n', 'primary', 'main', '/repo/app', NULL),
		('fix-login', 'n', 'worktree', 'team/fix', '/trees/owner/fix-login', NULL),
		('notes', 'n', 'folder', NULL, '/home/notes/', ''),
		('Chosen', 'n', 'worktree', 'b', '/trees/chosen', 'Chosen'),
		('team/new', 'n', 'worktree', 'team/new', '', NULL),
		('workspace', 'n', 'worktree', NULL, '', NULL)`); err != nil {
		t.Fatalf("seed workspaces: %v", err)
	}

	if err := Migrate(database); err != nil {
		t.Fatalf("migrate: %v", err)
	}

	rows, err := database.Query(`SELECT id, name FROM workspaces`)
	if err != nil {
		t.Fatalf("list workspaces: %v", err)
	}
	defer rows.Close()
	for rows.Next() {
		var id, name string
		if err := rows.Scan(&id, &name); err != nil {
			t.Fatalf("scan workspace: %v", err)
		}
		if name != id {
			t.Errorf("name = %q, want %q", name, id)
		}
	}
	if err := rows.Err(); err != nil {
		t.Fatalf("read workspaces: %v", err)
	}
}
