package sqlite

import "testing"

func TestMigrate_038RenamesDefaultPrimaryWorkspace(t *testing.T) {
	database, err := Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	applyMigrationsBefore(t, database, "038")
	if _, err := database.Exec(`INSERT INTO workspaces (id, node_id, kind, local_path, name) VALUES
		('default', 'n', 'primary', '/repo/app', 'local'),
		('renamed', 'n', 'primary', '/repo/other', 'mine'),
		('tree', 'n', 'worktree', '/trees/local', 'local')`); err != nil {
		t.Fatalf("seed workspaces: %v", err)
	}

	if err := Migrate(database); err != nil {
		t.Fatalf("migrate: %v", err)
	}

	want := map[string]string{"default": "main", "renamed": "mine", "tree": "local"}
	for id, wantName := range want {
		var name string
		if err := database.QueryRow(`SELECT name FROM workspaces WHERE id = ?`, id).Scan(&name); err != nil {
			t.Fatalf("read workspace %s: %v", id, err)
		}
		if name != wantName {
			t.Errorf("workspace %s name = %q, want %q", id, name, wantName)
		}
	}
}
