package upgrade

import (
	"fmt"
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
// account and a real database that lists the given workspace paths, and the
// 0.27 user memory.
func writeLegacyHome(t *testing.T, home string, workspaces ...string) {
	t.Helper()
	profile := legacyProfileDir(home)
	account := filepath.Join(profile, "accounts", "u1")
	writeLegacyDatabase(t, account, workspaces...)
	writeLegacyFile(t, filepath.Join(profile, "credential.yaml"), "user_id: u1\n")
	writeLegacyFile(t, filepath.Join(profile, "daemon.id"), "node-1")
	writeLegacyFile(t, filepath.Join(profile, "daemon.settings.json"), "{}")
	writeLegacyFile(t, filepath.Join(profile, "token-usage-model-pricing.json"), "prices")
	writeLegacyFile(t, filepath.Join(profile, "logs", "system.log"), "log")
	writeLegacyFile(t, filepath.Join(account, "task-templates.json"), "templates")
	writeLegacyFile(t, filepath.Join(account, "yishan-before-repair.db"), "old backup")
	writeLegacyFile(t, filepath.Join(home, "memory", "PERSONA.md"), "# Developer Persona\n")
	writeLegacyFile(t, filepath.Join(home, "contexts", "acme", "app", "MEMORY.md"), "# Project Memory\n")
	writeLegacyFile(t, filepath.Join(home, "contexts", "acme", "app", "task-context", "t1", "plan.md"), "# Plan\n")
	writeLegacyFile(t, filepath.Join(home, "contexts", "local-tasks", "t2", "notes.md"), "a note\n")
	writeLegacyFile(t, filepath.Join(home, "contexts", "local-tasks", "t2", ".local-task-document.lock"), "")
}

func writeLegacyDatabase(t *testing.T, dir string, workspaces ...string) {
	t.Helper()
	database, err := sqlite.Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = database.Close() }()
	if err := sqlite.Migrate(database); err != nil {
		t.Fatal(err)
	}
	project := `INSERT INTO projects (id, organization_id, name) VALUES ('p1', 'o1', 'app')`
	if _, err := database.Exec(project); err != nil {
		t.Fatal(err)
	}
	tasks := `INSERT INTO local_tasks (id, project_id, title, status, priority, created_at) VALUES
		('t1', 'p1', 'Project task', 'new', 'medium', '2026-06-16'),
		('t2', NULL, 'Own task', 'new', 'medium', '2026-11-02 10:00:00'),
		('t3', 'p1', 'Older project task', 'new', 'medium', '2026-12-01T08:00:00Z')`
	if _, err := database.Exec(tasks); err != nil {
		t.Fatal(err)
	}
	for i, path := range workspaces {
		if _, err := database.Exec(`INSERT INTO workspaces (id, project_id, node_id, branch, local_path)
			VALUES (?, 'p1', 'n1', ?, ?)`, fmt.Sprintf("w%d", i), fmt.Sprintf("b%d", i), path); err != nil {
			t.Fatal(err)
		}
	}
}

// writeClone writes a clone of the user whose .my-context is a real
// directory with a 0.27 MEMORY.md, and returns the clone.
func writeClone(t *testing.T, dir string) string {
	t.Helper()
	writeLegacyFile(t, filepath.Join(dir, ".my-context", "MEMORY.md"),
		"# Project Memory\n\n## Decisions\n\n- 2026-11-02 — Squash merge on main.\n")
	writeLegacyFile(t, filepath.Join(dir, ".my-context", "MEMORY.md.lock"), "")
	return dir
}

// linkContext writes a worktree whose .my-context links to target, which
// holds a 0.27 MEMORY.md, and returns the worktree.
func linkContext(t *testing.T, worktree, target string) string {
	t.Helper()
	writeLegacyFile(t, filepath.Join(target, "MEMORY.md"), "## Decisions\n\n- Keep the linked context.\n")
	if err := os.MkdirAll(worktree, 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(target, filepath.Join(worktree, ".my-context")); err != nil {
		t.Fatal(err)
	}
	return worktree
}

// userHomeFor makes a user home for the test, so ~/.yishan is the default
// Yishan home, and returns it with symlinks resolved.
func userHomeFor(t *testing.T) string {
	t.Helper()
	userHome, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Setenv("HOME", userHome)
	t.Setenv("USERPROFILE", userHome)
	return userHome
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
		if entry.IsDir() && entry.Name() == BackupsDirName {
			return filepath.SkipDir
		}
		switch {
		case entry.Type()&fs.ModeSymlink != 0:
			target, _ := os.Readlink(path)
			files[rel] = "link: " + target
		case !entry.IsDir():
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
	userHome := userHomeFor(t)
	home := filepath.Join(userHome, ".yishan")
	clone := writeClone(t, filepath.Join(userHome, "code", "app"))
	worktree := linkContext(t, filepath.Join(home, "worktrees", "acme", "app", "main"),
		filepath.Join(home, "contexts", "acme", "app"))
	writeLegacyHome(t, home, clone, worktree)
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
		if !exists(filepath.Join(home, rel)) {
			t.Errorf("%s is missing after the upgrade", rel)
		}
	}
	assertMissing(t, filepath.Join(home, "profiles", "default", "credential.yaml"))
	for _, path := range []string{
		filepath.Join(clone, ".my-context", "MEMORY.md.migrated"),
		filepath.Join(home, "data", "memory", "projects", "p1", "squash-merge-on-main.md"),
		filepath.Join(home, "contexts", "acme", "app", "MEMORY.md.migrated"),
		filepath.Join(home, "data", "memory", "user", "PERSONA.md.migrated"),
	} {
		if !exists(path) {
			t.Errorf("%s is missing after the upgrade", path)
		}
	}
	assertMissing(t, filepath.Join(home, "memory"))
	assertMissing(t, filepath.Join(clone, ".my-context", "memory"))
	for path, want := range map[string]string{
		filepath.Join(home, "data", "tasks", "2026-06", "t1", "plan.md"):  "# Plan\n",
		filepath.Join(home, "data", "tasks", "2026-11", "t2", "notes.md"): "a note\n",
	} {
		if got := readLegacyFile(t, path); got != want {
			t.Errorf("%s = %q, want %q", path, got, want)
		}
	}
	assertMissing(t, filepath.Join(home, "contexts", "acme", "app", "task-context"))
	assertMissing(t, filepath.Join(home, "contexts", "local-tasks"))
	assertMissing(t, filepath.Join(home, "data", "tasks", "2026-11", "t2", ".local-task-document.lock"))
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

func TestRunLeavesTheContextOfADeletedTask(t *testing.T) {
	userHome := userHomeFor(t)
	home := filepath.Join(userHome, ".yishan")
	writeLegacyHome(t, home)
	orphan := filepath.Join(home, "contexts", "local-tasks", "deleted", "notes.md")
	writeLegacyFile(t, orphan, "kept\n")

	report := runUpgrade(t, home)

	if len(report.Warnings) != 1 || !strings.Contains(report.Warnings[0], "no longer exists") {
		t.Fatalf("warnings = %q", report.Warnings)
	}
	if readLegacyFile(t, orphan) != "kept\n" {
		t.Fatal("the deleted task's context moved")
	}
	if !exists(filepath.Join(home, "data", "tasks", "2026-11", "t2", "notes.md")) {
		t.Fatal("the other task's context did not move")
	}
}

func TestRunMovesTheShallowestContextOfATask(t *testing.T) {
	userHome := userHomeFor(t)
	home := filepath.Join(userHome, ".yishan")
	writeLegacyHome(t, home)
	archived := filepath.Join(home, "contexts", "acme", "app", "archive", "old", "task-context", "t1", "plan.md")
	writeLegacyFile(t, archived, "# Archived plan\n")
	moved := filepath.Join(home, "contexts", "0a-uuid-project", "task-context", "t3", "plan.md")
	writeLegacyFile(t, moved, "# UUID project plan\n")

	runUpgrade(t, home)

	if got := readLegacyFile(t, filepath.Join(home, "data", "tasks", "2026-06", "t1", "plan.md")); got != "# Plan\n" {
		t.Fatalf("t1 plan = %q, want the project context's, not the archived copy", got)
	}
	if readLegacyFile(t, archived) != "# Archived plan\n" {
		t.Fatal("the archived copy moved")
	}
	if !exists(filepath.Join(home, "data", "tasks", "2026-12", "t3", "plan.md")) {
		t.Fatal("the UUID project's task context did not move")
	}
}
