package daemon

import (
	"path/filepath"
	"testing"
)

func TestMemoryDirsKeepProjectMemoryInContexts(t *testing.T) {
	data := filepath.Join(t.TempDir(), "data")

	dirs, err := memoryDirsFor(data)
	if err != nil {
		t.Fatal(err)
	}
	if dirs.User != filepath.Join(data, "memory", "user") ||
		dirs.Orgs != filepath.Join(data, "memory", "orgs") {
		t.Fatalf("dirs = %+v", dirs)
	}
}
