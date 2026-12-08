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

// The tests of a home without a marker (layout 0, 0.27 and before). They go
// with the layout 1 step.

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

func TestAMemoryFileThatFailsDoesNotStopTheUpgradeAndRetryConvertsIt(t *testing.T) {
	userHome := layouttest.UserHome(t)
	home := filepath.Join(userHome, ".yishan")
	clone := layouttest.WriteClone(t, filepath.Join(userHome, "code", "app"))
	// A file where the entry directory belongs makes every write fail.
	blocker := filepath.Join(home, "data", "memory", "projects", "p1")
	layouttest.WriteFile(t, blocker, "not a directory")
	layouttest.WriteLegacyHome(t, home, clone)

	report := runUpgrade(t, home)

	if report.Status != StatusUpgraded || len(report.Failed) != 1 ||
		!strings.Contains(report.Failed[0], "MEMORY.md") {
		t.Fatalf("report = %+v, want one MEMORY.md not converted", report)
	}
	marker, _, _ := ReadMarker(home)
	if len(marker.Problems) != 1 || !layouts.Exists(filepath.Join(clone, ".my-context", "MEMORY.md")) {
		t.Fatalf("marker = %+v, or the MEMORY.md moved", marker)
	}
	if up := runUpgrade(t, home); up.Status != StatusUpToDate || len(up.Failed) != 1 {
		t.Fatalf("a run without retry = %+v, want up to date with the problem listed", up)
	}

	if err := os.Remove(blocker); err != nil {
		t.Fatal(err)
	}
	later := func() time.Time { return upgradeTime.Add(time.Hour) }
	retried, err := Run(t.Context(), home, Options{Retry: true, Now: later})
	if err != nil || retried.Status != StatusRetried || len(retried.Failed) != 0 {
		t.Fatalf("retry = %+v, %v", retried, err)
	}
	marker, _, _ = ReadMarker(home)
	if len(marker.Problems) != 0 || !layouts.Exists(filepath.Join(clone, ".my-context", "MEMORY.md.migrated")) {
		t.Fatalf("after the retry: marker = %+v", marker)
	}
}
