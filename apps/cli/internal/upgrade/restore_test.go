package upgrade

import (
	"os"
	"path/filepath"
	"testing"

	"yishan/apps/cli/internal/upgrade/layouts"
	"yishan/apps/cli/internal/upgrade/layouts/layouttest"
)

func TestRestoreRefusesAChangedBackup(t *testing.T) {
	home := writeLayout1Home(t, layouttest.UserHome(t))
	runUpgrade(t, home)
	backupDir := filepath.Join(home, BackupsDirName, "0.28-20261205-153000")
	entry := filepath.Join(backupDir, "contexts", "acme", "app", "memory", "squash-merge-on-main.md")
	if err := os.WriteFile(entry, []byte("edited"), 0o600); err != nil {
		t.Fatal(err)
	}

	if _, err := Restore(home, filepath.Base(backupDir), upgradeTime); err == nil {
		t.Fatal("Restore accepted a changed backup")
	}
	if !layouts.Exists(filepath.Join(home, "data", "memory", "projects", "p1", "squash-merge-on-main.md")) {
		t.Fatal("a refused restore changed the home")
	}
}
