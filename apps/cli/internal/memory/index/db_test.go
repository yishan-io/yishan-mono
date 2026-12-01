package index

import (
	"database/sql"
	"errors"
	"path/filepath"
	"testing"
)

func openTestDB(t *testing.T) *DB {
	t.Helper()
	db, err := Open(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatalf("OpenDB: %v", err)
	}
	t.Cleanup(func() { db.Close() })
	return db
}

// ── basic CRUD ────────────────────────────────────────────────────────────────

func TestDB_UpsertAndGet(t *testing.T) {
	db := openTestDB(t)

	file := memoryFile{
		Path:        "/ctx/MEMORY.md",
		ProjectPath: "/ctx",
		ProjectID:   "proj-1",
		Type:        FileTypeMemory,
		Body:        "# Project Memory\n",
		Fingerprint: "abc123",
		IndexedAt:   1000,
	}
	if err := db.UpsertFile(file); err != nil {
		t.Fatalf("UpsertFile: %v", err)
	}

	got, found, err := db.GetByPath("/ctx/MEMORY.md")
	if err != nil || !found {
		t.Fatalf("GetByPath: found=%v err=%v", found, err)
	}
	if got.ProjectID != "proj-1" || got.Type != FileTypeMemory || got.Body != file.Body {
		t.Errorf("unexpected file: %+v", got)
	}
}

func TestDB_UpsertReplaces(t *testing.T) {
	db := openTestDB(t)

	f1 := memoryFile{
		Path:        "/ctx/MEMORY.md",
		ProjectPath: "/ctx",
		Type:        FileTypeMemory,
		Body:        "v1",
		Fingerprint: "fp1",
		IndexedAt:   1,
	}
	f2 := memoryFile{
		Path:        "/ctx/MEMORY.md",
		ProjectPath: "/ctx",
		Type:        FileTypeMemory,
		Body:        "v2",
		Fingerprint: "fp2",
		IndexedAt:   2,
	}

	if err := db.UpsertFile(f1); err != nil {
		t.Fatal(err)
	}
	if err := db.UpsertFile(f2); err != nil {
		t.Fatal(err)
	}

	got, _, _ := db.GetByPath("/ctx/MEMORY.md")
	if got.Body != "v2" || got.Fingerprint != "fp2" {
		t.Errorf("expected updated body=v2, got %q", got.Body)
	}
}

func TestDB_DeleteByPath(t *testing.T) {
	db := openTestDB(t)

	if err := db.UpsertFile(
		memoryFile{
			Path:        "/ctx/x.md",
			ProjectPath: "/ctx",
			Type:        FileTypeMemory,
			Body:        "x",
			Fingerprint: "fp",
			IndexedAt:   1,
		},
	); err != nil {
		t.Fatal(err)
	}
	if err := db.DeleteByPath("/ctx/x.md"); err != nil {
		t.Fatal(err)
	}

	_, found, _ := db.GetByPath("/ctx/x.md")
	if found {
		t.Error("expected file to be deleted")
	}
}

func TestDB_GetByPath_Missing(t *testing.T) {
	db := openTestDB(t)
	_, found, err := db.GetByPath("/nonexistent.md")
	if err != nil || found {
		t.Errorf("expected not found, got found=%v err=%v", found, err)
	}
}

func TestDB_AllPaths(t *testing.T) {
	db := openTestDB(t)

	paths := []string{"/ctx/a.md", "/ctx/b.md", "/ctx/c.md"}
	for _, p := range paths {
		if err := db.UpsertFile(
			memoryFile{
				Path:        p,
				ProjectPath: "/ctx",
				Type:        FileTypeMemory,
				Body:        "x",
				Fingerprint: "fp" + p,
				IndexedAt:   1,
			},
		); err != nil {
			t.Fatal(err)
		}
	}

	all, err := db.AllPaths()
	if err != nil {
		t.Fatal(err)
	}
	if len(all) != 3 {
		t.Errorf("expected 3 paths, got %d", len(all))
	}
}

// ── FTS5 search ───────────────────────────────────────────────────────────────

func TestOpenReadOnly_SearchWorks(t *testing.T) {
	dir := t.TempDir()
	dbPath := filepath.Join(dir, "test.db")

	db, err := Open(dbPath)
	if err != nil {
		t.Fatalf("OpenDB: %v", err)
	}
	db.UpsertFile(memoryFile{
		Path:        "/ctx/MEMORY.md",
		ProjectPath: "/ctx",
		ProjectID:   "proj-1",
		Type:        FileTypeMemory,
		Body:        "authentication module uses JWT tokens",
		Fingerprint: "abc123",
		IndexedAt:   1000,
	})
	db.Close()

	ro, err := OpenReadOnly(dbPath)
	if err != nil {
		t.Fatalf("OpenReadOnly: %v", err)
	}
	defer ro.Close()

	results, err := ro.SearchMemory(SearchInput{Query: "authentication", Limit: 10})
	if err != nil {
		t.Fatalf("SearchMemory: %v", err)
	}
	if len(results) != 1 {
		t.Fatalf("expected 1 result, got %d", len(results))
	}
	if results[0].Path != "/ctx/MEMORY.md" {
		t.Errorf("expected /ctx/MEMORY.md, got %s", results[0].Path)
	}
}

func TestOpenReadOnly_RejectsWrites(t *testing.T) {
	dir := t.TempDir()
	dbPath := filepath.Join(dir, "test.db")

	db, err := Open(dbPath)
	if err != nil {
		t.Fatalf("OpenDB: %v", err)
	}
	db.Close()

	ro, err := OpenReadOnly(dbPath)
	if err != nil {
		t.Fatalf("OpenReadOnly: %v", err)
	}
	defer ro.Close()

	err = ro.UpsertFile(memoryFile{
		Path:        "/ctx/test.md",
		ProjectPath: "/ctx",
		Type:        FileTypeMemory,
		Body:        "test",
		Fingerprint: "fp",
		IndexedAt:   1,
	})
	if err == nil {
		t.Error("expected UpsertFile to fail in read-only mode")
	}
}

func TestOpenReadOnly_RejectsMissingFile(t *testing.T) {
	_, err := OpenReadOnly(filepath.Join(t.TempDir(), "nonexistent.db"))
	if err == nil {
		t.Error("expected error when opening a non-existent read-only database")
	}
}

func TestOpenReadOnly_OldSchemaRequiresWritableReconcileUpgrade(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "old.db")
	seedOldMemorySchema(t, dbPath)
	if _, err := OpenReadOnly(dbPath); !errors.Is(err, ErrSchemaMigrationRequired) {
		t.Fatalf("OpenReadOnly error = %v, want migration required", err)
	}
	writable, err := Open(dbPath)
	if err != nil {
		t.Fatalf("OpenDB upgrade: %v", err)
	}
	if err := writable.Close(); err != nil {
		t.Fatal(err)
	}
	readOnly, err := OpenReadOnly(dbPath)
	if err != nil {
		t.Fatalf("OpenReadOnly after upgrade: %v", err)
	}
	defer readOnly.Close()
}

func seedOldMemorySchema(t *testing.T, dbPath string) {
	t.Helper()
	database, err := sql.Open("sqlite", dbPath)
	if err != nil {
		t.Fatal(err)
	}
	defer database.Close()
	_, err = database.Exec(`CREATE TABLE memory_files (
		id INTEGER PRIMARY KEY AUTOINCREMENT, path TEXT UNIQUE NOT NULL,
		project_path TEXT NOT NULL DEFAULT '', project_id TEXT NOT NULL DEFAULT '', type TEXT NOT NULL,
		body TEXT NOT NULL, fingerprint TEXT NOT NULL, indexed_at INTEGER NOT NULL);
		CREATE VIRTUAL TABLE memory_fts USING fts5(path, type, body, content='memory_files', content_rowid='id');`)
	if err != nil {
		t.Fatal(err)
	}
}
