package upgrade

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"yishan/apps/cli/internal/upgrade/layouts"
	"yishan/apps/cli/internal/upgrade/layouts/layouttest"
)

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
