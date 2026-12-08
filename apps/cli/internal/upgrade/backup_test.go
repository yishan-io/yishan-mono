package upgrade

import (
	"path/filepath"
	"strings"
	"testing"

	"yishan/apps/cli/internal/upgrade/layouts/layouttest"
)

func TestBackupKeepsFilesOutsideTheHomeUnderExternal(t *testing.T) {
	home := t.TempDir()
	outside := filepath.Join(t.TempDir(), "clone", ".my-context", "MEMORY.md")
	layouttest.WriteFile(t, outside, "memory")
	b, err := newBackup(home, "test", 0, upgradeTime)
	if err != nil {
		t.Fatal(err)
	}

	if err := b.Save(outside); err != nil {
		t.Fatal(err)
	}

	m, err := readManifest(b.dir)
	external := externalDirName + string(filepath.Separator)
	if err != nil || len(m.Files) != 1 || !strings.HasPrefix(m.Files[0].Backup, external) {
		t.Fatalf("manifest = %+v, %v", m, err)
	}
	if got := layouttest.ReadFile(t, filepath.Join(b.dir, m.Files[0].Backup)); got != "memory" {
		t.Fatalf("backed-up copy = %q", got)
	}
}
