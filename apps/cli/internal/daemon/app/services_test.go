package app

import (
	"os"
	"path/filepath"
	"testing"

	"yishan/apps/cli/internal/memory/summarize"
)

func TestInitMemory_NewPathOnly(t *testing.T) {
	root := t.TempDir()
	oldPath := filepath.Join(root, "memory.db")
	newPath := filepath.Join(root, "memory", "memory.db")

	_ = initMemoryService(root, summarize.Config{}, "", nil)

	if _, err := os.Stat(oldPath); !os.IsNotExist(err) {
		t.Fatal("expected old memory.db to not exist")
	}
	if _, err := os.Stat(newPath); err != nil {
		t.Fatalf("expected new memory/memory.db to exist: %v", err)
	}
}
