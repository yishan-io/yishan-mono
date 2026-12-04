package daemon

import (
	"path/filepath"
	"testing"
)

func TestMemoryDirsKeepProjectMemoryInContexts(t *testing.T) {
	yishanHome := filepath.Join(t.TempDir(), "yishan-home")
	t.Setenv("YISHAN_HOME", yishanHome)
	data := filepath.Join(yishanHome, "accounts", "user-1")

	dirs, err := memoryDirsFor(data)
	if err != nil {
		t.Fatal(err)
	}
	if dirs.User != filepath.Join(data, "memory", "user") || dirs.Projects != "" ||
		dirs.Legacy != filepath.Join(yishanHome, "memory") ||
		dirs.Orgs != filepath.Join(data, "memory", "orgs") {
		t.Fatalf("dirs = %+v", dirs)
	}
}
