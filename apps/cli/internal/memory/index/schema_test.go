package index

import (
	"database/sql"
	"path/filepath"
	"testing"
)

func TestOpen_RebuildsOldIndexAndKeepsOtherTables(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "old.db")
	seedOldMemorySchema(t, dbPath)
	conn, err := sql.Open("sqlite", dbPath)
	if err != nil {
		t.Fatal(err)
	}
	_, err = conn.Exec(`CREATE TABLE keep_me (id INTEGER); INSERT INTO keep_me VALUES (7);
		INSERT INTO memory_files (path, type, body, fingerprint, indexed_at) VALUES ('/old.md', 'memory', 'b', 'f', 1)`)
	_ = conn.Close() // the seed is written; a close error does not matter here
	if err != nil {
		t.Fatal(err)
	}

	db, err := Open(dbPath)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if version, err := readSchemaVersion(db.Conn()); err != nil || version != schemaVersion {
		t.Fatalf("schema version = %d, %v", version, err)
	}
	if paths, err := db.AllPaths(); err != nil || len(paths) != 0 {
		t.Fatalf("rebuilt index still holds %v, %v", paths, err)
	}
	var kept int
	if err := db.Conn().QueryRow(`SELECT id FROM keep_me`).Scan(&kept); err != nil || kept != 7 {
		t.Fatalf("other table lost: %d, %v", kept, err)
	}
}

func TestOpen_KeepsCurrentIndex(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "memory.db")
	db, err := Open(dbPath)
	if err != nil {
		t.Fatal(err)
	}
	if err := db.UpsertFile(memoryFile{Path: "/a.md", Type: FileTypeDoc, Body: "b", Fingerprint: "f"}); err != nil {
		t.Fatal(err)
	}
	if err := db.Close(); err != nil {
		t.Fatal(err)
	}
	reopened, err := Open(dbPath)
	if err != nil {
		t.Fatal(err)
	}
	defer reopened.Close()
	if _, found, err := reopened.GetByPath("/a.md"); err != nil || !found {
		t.Fatalf("row lost on reopen: %t, %v", found, err)
	}
}
