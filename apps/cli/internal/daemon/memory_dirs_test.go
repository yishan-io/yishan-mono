package daemon

import (
	"path/filepath"
	"testing"
)

func TestMemoryDirsSandboxOtherProfiles(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	data := filepath.Join(home, "data")

	shared, err := memoryDirsFor("default", data)
	if err != nil {
		t.Fatal(err)
	}
	if shared.User != filepath.Join(data, "memory", "user") || shared.Projects != "" ||
		shared.Legacy != filepath.Join(home, ".yishan", "memory") ||
		shared.Orgs != filepath.Join(data, "memory", "orgs") {
		t.Fatalf("default = %+v", shared)
	}
	dev, err := memoryDirsFor("dev", data)
	if err != nil {
		t.Fatal(err)
	}
	if dev.User != filepath.Join(data, "memory", "user") || dev.Projects != filepath.Join(data, "memory", "projects") ||
		dev.Orgs != shared.Orgs || dev.Legacy != "" {
		t.Fatalf("dev = %+v", dev)
	}
}
