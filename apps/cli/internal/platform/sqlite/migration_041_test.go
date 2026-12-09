package sqlite

import "testing"

func TestMigrate_041DropsFolderMetadataAndKeepsRows(t *testing.T) {
	database, err := Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	applyMigrationsBefore(t, database, "041")
	if _, err := database.Exec(`INSERT INTO workspaces (id, node_id, kind, local_path, name, icon, color)
		VALUES ('notes', 'n', 'folder', '/notes', 'Notes', 'book', '#fff')`); err != nil {
		t.Fatalf("seed workspace: %v", err)
	}
	if _, err := database.Exec(`INSERT INTO local_tasks (id, project_id, project_kind, project_name, title,
		status, priority) VALUES ('task', 'notes', 'folder', 'Notes', 'Write', 'new', 'medium')`); err != nil {
		t.Fatalf("seed task: %v", err)
	}

	if err := Migrate(database); err != nil {
		t.Fatalf("migrate: %v", err)
	}

	for table, column := range map[string]string{
		"workspaces": "icon", "local_tasks": "project_kind",
	} {
		var count int
		if err := database.QueryRow(`SELECT COUNT(*) FROM pragma_table_info(?) WHERE name = ?`,
			table, column).Scan(&count); err != nil || count != 0 {
			t.Errorf("%s.%s still exists: count %d, %v", table, column, count, err)
		}
	}
	var title string
	if err := database.QueryRow(`SELECT title FROM local_tasks WHERE project_id = 'notes'`).Scan(&title); err != nil ||
		title != "Write" {
		t.Fatalf("task = %q, %v", title, err)
	}
}
