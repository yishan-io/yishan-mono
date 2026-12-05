package upgrade

import (
	"io/fs"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"yishan/apps/cli/internal/platform/sqlite"
)

var upgradeTime = time.Date(2026, 12, 5, 15, 30, 0, 0, time.UTC)

func runUpgrade(t *testing.T, home string) Report {
	t.Helper()
	report, err := Run(t.Context(), home, Options{Now: func() time.Time { return upgradeTime }})
	if err != nil {
		t.Fatal(err)
	}
	return report
}

// writeLegacyHome writes a Yishan 0.27 home: the default profile with one
// account and a real database, and the 0.27 user memory.
func writeLegacyHome(t *testing.T, home string) {
	t.Helper()
	profile := legacyProfileDir(home)
	account := filepath.Join(profile, "accounts", "u1")
	database, err := sqlite.Open(account)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := database.Exec(`CREATE TABLE notes (body TEXT); INSERT INTO notes VALUES ('kept')`); err != nil {
		t.Fatal(err)
	}
	if err := database.Close(); err != nil {
		t.Fatal(err)
	}
	writeLegacyFile(t, filepath.Join(profile, "credential.yaml"), "user_id: u1\n")
	writeLegacyFile(t, filepath.Join(profile, "daemon.id"), "node-1")
	writeLegacyFile(t, filepath.Join(profile, "daemon.settings.json"), "{}")
	writeLegacyFile(t, filepath.Join(profile, "token-usage-model-pricing.json"), "prices")
	writeLegacyFile(t, filepath.Join(profile, "logs", "system.log"), "log")
	writeLegacyFile(t, filepath.Join(account, "task-templates.json"), "templates")
	writeLegacyFile(t, filepath.Join(account, "yishan-before-repair.db"), "old backup")
	writeLegacyFile(t, filepath.Join(home, "memory", "PERSONA.md"), "# Developer Persona\n")
	writeLegacyFile(t, filepath.Join(home, "contexts", "acme", "app", "MEMORY.md"), "# Project Memory\n")
}

// snapshot reads every file of home outside backups/.
func snapshot(t *testing.T, home string) map[string]string {
	t.Helper()
	files := map[string]string{}
	err := filepath.WalkDir(home, func(path string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		rel, _ := filepath.Rel(home, path)
		if entry.IsDir() && rel == BackupsDirName {
			return filepath.SkipDir
		}
		if !entry.IsDir() {
			files[rel] = readLegacyFile(t, path)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return files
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
	assertMissing(t, filepath.Join(home, BackupsDirName))
	if report := runUpgrade(t, home); report.Status != StatusUpToDate {
		t.Fatalf("second run status = %s, want up-to-date", report.Status)
	}
}

func TestRunUpgradesALegacyHomeAndRestorePutsItBack(t *testing.T) {
	home := t.TempDir()
	writeLegacyHome(t, home)
	before := snapshot(t, home)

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
		"cache/token-usage-model-pricing.json", "logs/system.log", "daemon.id", "memory/PERSONA.md",
		filepath.Join(wantBackup, "report.md"), filepath.Join(wantBackup, "memory/PERSONA.md"),
		filepath.Join(wantBackup, "profiles/default/accounts/u1/yishan.db")} {
		if !exists(filepath.Join(home, rel)) {
			t.Errorf("%s is missing after the upgrade", rel)
		}
	}
	assertMissing(t, filepath.Join(home, "profiles", "default", "credential.yaml"))
	if runUpgrade(t, home).Status != StatusUpToDate {
		t.Fatal("a second run upgraded again")
	}

	setAside, err := Restore(home, filepath.Base(wantBackup), upgradeTime.Add(time.Hour))
	if err != nil {
		t.Fatal(err)
	}
	after := snapshot(t, home)
	if !maps.Equal(before, after) {
		t.Fatalf("restored home differs:\nbefore %v\nafter  %v",
			slices.Sorted(maps.Keys(before)), slices.Sorted(maps.Keys(after)))
	}
	if !exists(filepath.Join(setAside, "data", "yishan.db")) || !exists(filepath.Join(setAside, "daemon.id")) {
		t.Fatalf("the upgraded entries were not set aside in %s", setAside)
	}
	if _, ok, _ := ReadMarker(home); ok {
		t.Fatal("the marker survived the restore")
	}
}

func TestRunLeavesNoMarkerWhenAStepFails(t *testing.T) {
	home := t.TempDir()
	writeLegacyFile(t, filepath.Join(home, "accounts", "u1", "yishan.db"), "not a database")

	_, err := Run(t.Context(), home, Options{Now: func() time.Time { return upgradeTime }})

	if err == nil || !strings.Contains(err.Error(), "migrate the database") ||
		!strings.Contains(err.Error(), "0.27-20261205-153000") {
		t.Fatalf("Run error = %v, want the failed step and the backup named", err)
	}
	if _, ok, _ := ReadMarker(home); ok {
		t.Fatal("a failed upgrade wrote the marker")
	}
	report := readLegacyFile(t, filepath.Join(home, BackupsDirName, "0.27-20261205-153000", "report.md"))
	if !strings.Contains(report, "**Failed:**") {
		t.Fatalf("report = %q", report)
	}
}

func TestRestoreRefusesAChangedBackup(t *testing.T) {
	home := t.TempDir()
	writeLegacyHome(t, home)
	runUpgrade(t, home)
	backupDir := filepath.Join(home, BackupsDirName, "0.27-20261205-153000")
	if err := os.WriteFile(filepath.Join(backupDir, "memory", "PERSONA.md"), []byte("edited"), 0o600); err != nil {
		t.Fatal(err)
	}

	if _, err := Restore(home, filepath.Base(backupDir), upgradeTime); err == nil {
		t.Fatal("Restore accepted a changed backup")
	}
	if !exists(filepath.Join(home, "data", "yishan.db")) {
		t.Fatal("a refused restore changed the home")
	}
}

func TestBackupKeepsFilesOutsideTheHomeUnderExternal(t *testing.T) {
	home := t.TempDir()
	outside := filepath.Join(t.TempDir(), "clone", ".my-context", "MEMORY.md")
	writeLegacyFile(t, outside, "memory")
	b, err := newBackup(home, "test", 0, upgradeTime)
	if err != nil {
		t.Fatal(err)
	}

	if err := b.save(outside); err != nil {
		t.Fatal(err)
	}

	m, err := readManifest(b.dir)
	external := externalDirName + string(filepath.Separator)
	if err != nil || len(m.Files) != 1 || !strings.HasPrefix(m.Files[0].Backup, external) {
		t.Fatalf("manifest = %+v, %v", m, err)
	}
	if got := readLegacyFile(t, filepath.Join(b.dir, m.Files[0].Backup)); got != "memory" {
		t.Fatalf("backed-up copy = %q", got)
	}
}
