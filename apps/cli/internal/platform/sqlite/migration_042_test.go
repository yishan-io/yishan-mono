package sqlite

import (
	"database/sql"
	"testing"
)

func TestMigrate_042AddsNullableExternalURL(t *testing.T) {
	database, err := Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	applyMigrationsBefore(t, database, "042")
	if _, err := database.Exec(`INSERT INTO local_tasks (id, title, status, priority)
		VALUES ('task', 'Existing', 'new', 'medium')`); err != nil {
		t.Fatalf("seed task: %v", err)
	}

	if err := Migrate(database); err != nil {
		t.Fatalf("migrate: %v", err)
	}

	var externalURL sql.NullString
	if err := database.QueryRow(`SELECT external_url FROM local_tasks WHERE id = 'task'`).
		Scan(&externalURL); err != nil || externalURL.Valid {
		t.Fatalf("external_url = %#v, %v; want NULL", externalURL, err)
	}
}
