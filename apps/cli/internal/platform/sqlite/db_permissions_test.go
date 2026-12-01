//go:build !windows

package sqlite

import (
	"os"
	"path/filepath"
	"testing"
)

func TestOpenKeepsTheDatabaseOwnerOnly(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, databaseFileName)
	// An existing database from an older version may be world-readable.
	if err := os.WriteFile(path, nil, 0o644); err != nil {
		t.Fatal(err)
	}
	database, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer database.Close()
	if err := Migrate(database); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{path, path + "-wal", path + "-shm"} {
		info, err := os.Stat(name)
		if err != nil {
			t.Fatalf("%s: %v", filepath.Base(name), err)
		}
		if mode := info.Mode().Perm(); mode != 0o600 {
			t.Errorf("%s mode = %o, want 600", filepath.Base(name), mode)
		}
	}
}

func TestOpenCreatesAnOwnerOnlyProfileDirectory(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "profile")
	database, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer database.Close()
	info, err := os.Stat(dir)
	if err != nil {
		t.Fatal(err)
	}
	if mode := info.Mode().Perm(); mode != 0o700 {
		t.Errorf("profile dir mode = %o, want 700", mode)
	}
}
