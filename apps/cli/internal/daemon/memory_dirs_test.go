package daemon

import (
	"path/filepath"
	"testing"
)

func TestMemoryDirsKeepAllMemoryInTheDataDir(t *testing.T) {
	data := filepath.Join(t.TempDir(), "data")

	dirs, err := memoryDirsFor(data)
	if err != nil {
		t.Fatal(err)
	}
	memoryDir := filepath.Join(data, "memory")
	if dirs.User != filepath.Join(memoryDir, "user") || dirs.Projects != filepath.Join(memoryDir, "projects") {
		t.Fatalf("dirs = %+v", dirs)
	}
}
