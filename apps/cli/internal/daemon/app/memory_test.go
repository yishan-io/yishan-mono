package app

import (
	"os"
	"path/filepath"
	"testing"
)

func TestNewMemory_OpensDatabaseUnderMemoryDir(t *testing.T) {
	root := t.TempDir()
	lc := &lifecycle{}
	mem := newMemory(Config{DataDir: root}, newStores(openTestDB(t)), &services{}, lc)
	if mem == nil {
		t.Fatal("memory service not built")
	}
	defer lc.Stop()

	if _, err := os.Stat(filepath.Join(root, "memory.db")); !os.IsNotExist(err) {
		t.Fatal("expected no memory.db at the data dir root")
	}
	if _, err := os.Stat(filepath.Join(root, "memory", "memory.db")); err != nil {
		t.Fatalf("expected memory/memory.db to exist: %v", err)
	}
}
