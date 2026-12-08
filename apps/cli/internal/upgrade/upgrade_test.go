package upgrade

import (
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"yishan/apps/cli/internal/upgrade/layouts"
	"yishan/apps/cli/internal/upgrade/layouts/layouttest"
)

var upgradeTime = layouttest.Time

func runUpgrade(t *testing.T, home string) Report {
	t.Helper()
	report, err := Run(t.Context(), home, Options{Now: func() time.Time { return upgradeTime }})
	if err != nil {
		t.Fatal(err)
	}
	return report
}

// snapshot reads every file of home outside backups/.
func snapshot(t *testing.T, home string) map[string]string {
	t.Helper()
	return layouttest.Snapshot(t, home)
}

func TestRunMarksAFreshHome(t *testing.T) {
	home := t.TempDir()

	if report := runUpgrade(t, home); report.Status != StatusFresh {
		t.Fatalf("status = %s, want fresh", report.Status)
	}
	marker, ok, err := ReadMarker(home)
	if err != nil || !ok || marker.Layout != CurrentLayout || marker.Backup != "" {
		t.Fatalf("marker = %+v, %v, %v", marker, ok, err)
	}
	layouttest.AssertMissing(t, filepath.Join(home, BackupsDirName))
	if report := runUpgrade(t, home); report.Status != StatusUpToDate {
		t.Fatalf("second run status = %s, want up-to-date", report.Status)
	}
}

func TestRunUpgradesALegacyHomeAndRestorePutsItBack(t *testing.T) {
	userHome := layouttest.UserHome(t)
	home := filepath.Join(userHome, ".yishan")
	clone := layouttest.WriteClone(t, filepath.Join(userHome, "code", "app"))
	worktree := layouttest.LinkContext(t, filepath.Join(home, "worktrees", "acme", "app", "main"),
		filepath.Join(home, "contexts", "acme", "app"))
	layouttest.WriteLegacyHome(t, home, clone, worktree)
	before := snapshot(t, userHome)

	report := runUpgrade(t, home)

	if report.Status != StatusUpgraded || len(report.Warnings) != 0 {
		t.Fatalf("report = %+v", report)
	}
	marker, ok, _ := ReadMarker(home)
	wantBackup := filepath.Join(BackupsDirName, "0.27-20261205-153000")
	if !ok || marker.Backup != wantBackup || marker.UpgradedFrom != "0.27" {
		t.Fatalf("marker = %+v", marker)
	}
	for _, rel := range []string{"cloud/credential.yaml", "data/yishan.db", "data/task-templates.json",
		"cache/token-usage-model-pricing.json", "logs/system.log", "daemon.id",
		filepath.Join(wantBackup, "report.md"), filepath.Join(wantBackup, "memory/PERSONA.md"),
		filepath.Join(wantBackup, "profiles/default/accounts/u1/yishan.db")} {
		if !layouts.Exists(filepath.Join(home, rel)) {
			t.Errorf("%s is missing after the upgrade", rel)
		}
	}
	layouttest.AssertMissing(t, filepath.Join(home, "profiles", "default", "credential.yaml"))
	for _, path := range []string{
		filepath.Join(clone, ".my-context", "MEMORY.md.migrated"),
		filepath.Join(home, "data", "memory", "projects", "p1", "squash-merge-on-main.md"),
		filepath.Join(home, "contexts", "acme", "app", "MEMORY.md.migrated"),
		filepath.Join(home, "data", "memory", "user", "PERSONA.md.migrated"),
	} {
		if !layouts.Exists(path) {
			t.Errorf("%s is missing after the upgrade", path)
		}
	}
	layouttest.AssertMissing(t, filepath.Join(home, "memory"))
	layouttest.AssertMissing(t, filepath.Join(clone, ".my-context", "memory"))
	for path, want := range map[string]string{
		filepath.Join(home, "data", "tasks", "2026-06", "t1", "plan.md"):  "# Plan\n",
		filepath.Join(home, "data", "tasks", "2026-11", "t2", "notes.md"): "a note\n",
	} {
		if got := layouttest.ReadFile(t, path); got != want {
			t.Errorf("%s = %q, want %q", path, got, want)
		}
	}
	layouttest.AssertMissing(t, filepath.Join(home, "contexts", "acme", "app", "task-context"))
	layouttest.AssertMissing(t, filepath.Join(home, "contexts", "local-tasks"))
	layouttest.AssertMissing(t, filepath.Join(home, "data", "tasks", "2026-11", "t2", ".local-task-document.lock"))
	if runUpgrade(t, home).Status != StatusUpToDate {
		t.Fatal("a second run upgraded again")
	}

	setAside, err := Restore(home, filepath.Base(wantBackup), upgradeTime.Add(time.Hour))
	if err != nil {
		t.Fatal(err)
	}
	after := snapshot(t, userHome)
	if !maps.Equal(before, after) {
		t.Fatalf("restored home differs:\nbefore %v\nafter  %v",
			slices.Sorted(maps.Keys(before)), slices.Sorted(maps.Keys(after)))
	}
	if !layouts.Exists(filepath.Join(setAside, "data", "yishan.db")) ||
		!layouts.Exists(filepath.Join(setAside, "daemon.id")) {
		t.Fatalf("the upgraded entries were not set aside in %s", setAside)
	}
	if _, ok, _ := ReadMarker(home); ok {
		t.Fatal("the marker survived the restore")
	}
}

func TestRunLeavesNoMarkerWhenAStepFails(t *testing.T) {
	home := t.TempDir()
	layouttest.WriteFile(t, filepath.Join(home, "accounts", "u1", "yishan.db"), "not a database")

	_, err := Run(t.Context(), home, Options{Now: func() time.Time { return upgradeTime }})

	if err == nil || !strings.Contains(err.Error(), "migrate the database") ||
		!strings.Contains(err.Error(), "0.27-20261205-153000") {
		t.Fatalf("Run error = %v, want the failed step and the backup named", err)
	}
	if _, ok, _ := ReadMarker(home); ok {
		t.Fatal("a failed upgrade wrote the marker")
	}
	report := layouttest.ReadFile(t, filepath.Join(home, BackupsDirName, "0.27-20261205-153000", "report.md"))
	if !strings.Contains(report, "**Failed:**") {
		t.Fatalf("report = %q", report)
	}
}

func TestRestoreRefusesAChangedBackup(t *testing.T) {
	home := t.TempDir()
	layouttest.WriteLegacyHome(t, home)
	runUpgrade(t, home)
	backupDir := filepath.Join(home, BackupsDirName, "0.27-20261205-153000")
	if err := os.WriteFile(filepath.Join(backupDir, "memory", "PERSONA.md"), []byte("edited"), 0o600); err != nil {
		t.Fatal(err)
	}

	if _, err := Restore(home, filepath.Base(backupDir), upgradeTime); err == nil {
		t.Fatal("Restore accepted a changed backup")
	}
	if !layouts.Exists(filepath.Join(home, "data", "yishan.db")) {
		t.Fatal("a refused restore changed the home")
	}
}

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
