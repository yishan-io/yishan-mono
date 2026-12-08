package upgrade

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestADevHomeLeavesTheContextsOfTheDefaultHomeAlone(t *testing.T) {
	userHome := userHomeFor(t)
	devHome := filepath.Join(userHome, ".yishan-dev")
	realContext := filepath.Join(userHome, ".yishan", "contexts", "acme", "app")
	clone := linkContext(t, filepath.Join(userHome, "code", "app"), realContext)
	ownWorktree := linkContext(t, filepath.Join(devHome, "worktrees", "acme", "app", "main"),
		filepath.Join(devHome, "contexts", "acme", "app"))
	writeLegacyDatabase(t, filepath.Join(devHome, "data"), clone, ownWorktree)

	report := runUpgrade(t, devHome)

	if report.Status != StatusUpgraded || len(report.Failed) != 0 {
		t.Fatalf("report = %+v", report)
	}
	if !exists(filepath.Join(realContext, "MEMORY.md")) || exists(filepath.Join(realContext, "memory")) {
		t.Fatal("the dev home converted the memory of the default home")
	}
	if !exists(filepath.Join(devHome, "contexts", "acme", "app", "MEMORY.md.migrated")) {
		t.Fatal("the dev home did not convert its own context")
	}
}

func TestAMemoryFileThatFailsDoesNotStopTheUpgradeAndRetryConvertsIt(t *testing.T) {
	userHome := userHomeFor(t)
	home := filepath.Join(userHome, ".yishan")
	clone := writeClone(t, filepath.Join(userHome, "code", "app"))
	// A file where the entry directory belongs makes every write fail.
	blocker := filepath.Join(home, "data", "memory", "projects", "p1")
	writeLegacyFile(t, blocker, "not a directory")
	writeLegacyHome(t, home, clone)

	report := runUpgrade(t, home)

	if report.Status != StatusUpgraded || len(report.Failed) != 1 ||
		!strings.Contains(report.Failed[0], "MEMORY.md") {
		t.Fatalf("report = %+v, want one MEMORY.md not converted", report)
	}
	marker, _, _ := ReadMarker(home)
	if len(marker.Problems) != 1 || !exists(filepath.Join(clone, ".my-context", "MEMORY.md")) {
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
	if len(marker.Problems) != 0 || !exists(filepath.Join(clone, ".my-context", "MEMORY.md.migrated")) {
		t.Fatalf("after the retry: marker = %+v", marker)
	}
}
