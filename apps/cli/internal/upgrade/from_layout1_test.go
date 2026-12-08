package upgrade

import (
	"context"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"yishan/apps/cli/internal/memory"
	"yishan/apps/cli/internal/upgrade/layouts"
	"yishan/apps/cli/internal/upgrade/layouts/layouttest"
)

// The tests of a home of layout 1 (0.28).

// writeLayout1Home writes a home with the 0.28 layout under userHome, with
// its marker; see layouttest.WriteLayout1Home.
func writeLayout1Home(t *testing.T, userHome string) string {
	t.Helper()
	home := layouttest.WriteLayout1Home(t, userHome)
	if err := writeMarker(home, Marker{
		Layout: 1, UpgradedFrom: "0.27", UpgradedAt: upgradeTime, Backup: "backups/0.27-x",
		Problems: []string{"old problem"},
	}); err != nil {
		t.Fatal(err)
	}
	return home
}

func TestRunMovesProjectEntriesOfALayout1HomeAndRestorePutsThemBack(t *testing.T) {
	userHome := layouttest.UserHome(t)
	home := writeLayout1Home(t, userHome)
	before := dataSnapshot(t, userHome)

	report := runUpgrade(t, home)

	if report.Status != StatusUpgraded || len(report.Failed) != 0 || len(report.Done) != 2 ||
		!strings.Contains(report.Done[0], "moved 1 memory entries of project p1") {
		t.Fatalf("report = %+v", report)
	}
	projects := filepath.Join(home, "data", "memory", "projects")
	for _, path := range []string{
		filepath.Join(projects, "p1", "squash-merge-on-main.md"), filepath.Join(projects, "p2", "release-from-tags.md"),
	} {
		if !layouts.Exists(path) {
			t.Errorf("%s is missing after the upgrade", path)
		}
	}
	layouttest.AssertMissing(t, filepath.Join(home, "contexts", "acme", "app", "memory"))
	layouttest.AssertMissing(t, filepath.Join(home, "contexts", "p2", "memory"))
	wantBackup := filepath.Join(BackupsDirName, "0.28-20261205-153000")
	marker, _, _ := ReadMarker(home)
	if marker.Layout != CurrentLayout || marker.Backup != wantBackup || marker.UpgradedFrom != "0.28" ||
		!slices.Equal(marker.Problems, []string{"old problem"}) {
		t.Fatalf("marker = %+v", marker)
	}
	if !strings.Contains(layouttest.ReadFile(t, filepath.Join(home, wantBackup, "report.md")), "project p2") {
		t.Fatal("the report does not list the moves")
	}
	assertIndexedIn(t, home, "p1", "squash-merge-on-main")
	if again := runUpgrade(t, home); again.Status != StatusUpToDate {
		t.Fatalf("a second run = %+v", again)
	}

	if _, err := Restore(home, filepath.Base(wantBackup), upgradeTime.Add(time.Hour)); err != nil {
		t.Fatal(err)
	}
	if after := dataSnapshot(t, userHome); !maps.Equal(before, after) {
		t.Fatalf("restored home differs:\nbefore %v\nafter  %v",
			slices.Sorted(maps.Keys(before)), slices.Sorted(maps.Keys(after)))
	}
	if restored, ok, _ := ReadMarker(home); !ok || restored.Layout != 1 {
		t.Fatalf("marker after the restore = %+v, %t", restored, ok)
	}
}

// dataSnapshot is snapshot without the files a daemon of a layout 1 home
// leaves anyway: its lock and the database's write-ahead log.
func dataSnapshot(t *testing.T, userHome string) map[string]string {
	t.Helper()
	files := snapshot(t, userHome)
	maps.DeleteFunc(files, func(rel, _ string) bool {
		return strings.HasPrefix(rel, filepath.Join(".yishan", "run")+string(filepath.Separator)) ||
			strings.HasSuffix(rel, "-wal") || strings.HasSuffix(rel, "-shm")
	})
	return files
}

// assertIndexedIn starts the memory as the daemon does, with a reconcile,
// and checks that a search finds the entry slug of projectID in its new
// directory, listed in its INDEX.md.
func assertIndexedIn(t *testing.T, home, projectID, slug string) {
	t.Helper()
	memoryDir := filepath.Join(home, "data", "memory")
	projectDir := filepath.Join(memoryDir, "projects", projectID)
	svc, err := memory.NewService(memory.Deps{DBPath: filepath.Join(memoryDir, "memory.db"),
		UserDir: filepath.Join(memoryDir, "user"), ProjectsDir: filepath.Join(memoryDir, "projects")})
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = svc.Close() }()
	if _, err := svc.Reconcile(nil, nil); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(layouttest.ReadFile(t, filepath.Join(projectDir, "INDEX.md")), slug) {
		t.Fatalf("INDEX.md of %s does not list %s", projectID, slug)
	}
	results, err := svc.Search(context.Background(),
		memory.SearchRequest{Query: "walnut", ProjectID: projectID, RemoteHost: true})
	if err != nil {
		t.Fatal(err)
	}
	for _, r := range results {
		if r.Slug == slug && r.ProjectID == projectID && filepath.Dir(r.Path) == projectDir {
			return
		}
	}
	t.Fatalf("search results = %+v, want %s of %s", results, slug, projectID)
}

func TestRunMarksALayout1HomeWithoutProjectEntries(t *testing.T) {
	home := t.TempDir()
	if err := writeMarker(home, Marker{Layout: 1, Problems: []string{"old problem"}}); err != nil {
		t.Fatal(err)
	}

	report := runUpgrade(t, home)

	marker, _, _ := ReadMarker(home)
	if report.Status != StatusFresh || marker.Layout != CurrentLayout ||
		!slices.Equal(marker.Problems, []string{"old problem"}) {
		t.Fatalf("report = %+v, marker = %+v", report, marker)
	}
	layouttest.AssertMissing(t, filepath.Join(home, BackupsDirName))
}

func TestRetryMovesTheProjectEntriesAnUpgradeCouldNot(t *testing.T) {
	userHome := layouttest.UserHome(t)
	home := writeLayout1Home(t, userHome)
	// A different file where an entry goes makes the move of p1 fail.
	conflict := filepath.Join(home, "data", "memory", "projects", "p1", "squash-merge-on-main.md")
	layouttest.WriteFile(t, conflict, "other")

	report := runUpgrade(t, home)

	if len(report.Failed) != 1 || !strings.Contains(report.Failed[0], "other content") {
		t.Fatalf("report = %+v, want the p1 move not done", report)
	}
	if marker, _, _ := ReadMarker(home); len(marker.Problems) != 2 {
		t.Fatalf("marker problems = %q", marker.Problems)
	}
	if err := os.Remove(conflict); err != nil {
		t.Fatal(err)
	}
	later := func() time.Time { return upgradeTime.Add(time.Hour) }
	retried, err := Run(t.Context(), home, Options{Retry: true, Now: later})
	if err != nil || retried.Status != StatusRetried || len(retried.Failed) != 0 {
		t.Fatalf("retry = %+v, %v", retried, err)
	}
	layouttest.AssertMissing(t, filepath.Join(home, "contexts", "acme", "app", "memory"))
	if marker, _, _ := ReadMarker(home); len(marker.Problems) != 0 || marker.Layout != CurrentLayout {
		t.Fatalf("marker after the retry = %+v", marker)
	}
}
