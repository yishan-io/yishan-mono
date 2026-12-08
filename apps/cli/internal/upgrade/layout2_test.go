package upgrade

import (
	"context"
	"database/sql"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"yishan/apps/cli/internal/memory"
	"yishan/apps/cli/internal/memory/entry"
	"yishan/apps/cli/internal/platform/sqlite"
)

// writeLayout1Home writes a home with the 0.28 layout under userHome:
// project p1 with a worktree that links contexts/acme/app, project p2 with
// only contexts/p2, each with entries in the context root's memory/.
func writeLayout1Home(t *testing.T, userHome string) string {
	t.Helper()
	home := filepath.Join(userHome, ".yishan")
	worktree := filepath.Join(home, "worktrees", "acme", "app", "main")
	if err := os.MkdirAll(worktree, 0o700); err != nil {
		t.Fatal(err)
	}
	appContext := filepath.Join(home, "contexts", "acme", "app")
	if err := os.Symlink(appContext, filepath.Join(worktree, ".my-context")); err != nil {
		t.Fatal(err)
	}
	dataDir := filepath.Join(home, "data")
	writeLegacyDatabase(t, dataDir, worktree)
	addProject(t, dataDir, "p2")
	writeEntries(t, filepath.Join(appContext, "memory"), "squash-merge-on-main")
	writeEntries(t, filepath.Join(home, "contexts", "p2", "memory"), "release-from-tags")
	if err := writeMarker(home, Marker{
		Layout: 1, UpgradedFrom: "0.27", UpgradedAt: upgradeTime, Backup: "backups/0.27-x",
		Problems: []string{"old problem"},
	}); err != nil {
		t.Fatal(err)
	}
	return home
}

func addProject(t *testing.T, dataDir, projectID string) {
	t.Helper()
	database, err := sqlite.Open(dataDir)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = database.Close() }()
	if _, err := database.Exec(`INSERT INTO projects (id, organization_id, name) VALUES (?, 'o1', ?)`,
		projectID, projectID); err != nil {
		t.Fatal(err)
	}
}

func writeEntries(t *testing.T, dir string, slugs ...string) {
	t.Helper()
	var entries []entry.Entry
	for _, slug := range slugs {
		e := entry.Entry{Slug: slug, Type: entry.TypeDecision, Title: "Title of " + slug, Created: "2026-12-01",
			Updated: "2026-12-01", Status: entry.StatusActive, Body: "Decided under the walnut tree."}
		if err := entry.Save(dir, e); err != nil {
			t.Fatal(err)
		}
		entries = append(entries, e)
	}
	if err := entry.WriteIndex(dir, entries); err != nil {
		t.Fatal(err)
	}
}

func TestRunMovesProjectEntriesOfALayout1HomeAndRestorePutsThemBack(t *testing.T) {
	userHome := userHomeFor(t)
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
		if !exists(path) {
			t.Errorf("%s is missing after the upgrade", path)
		}
	}
	assertMissing(t, filepath.Join(home, "contexts", "acme", "app", "memory"))
	assertMissing(t, filepath.Join(home, "contexts", "p2", "memory"))
	wantBackup := filepath.Join(BackupsDirName, "0.28-20261205-153000")
	marker, _, _ := ReadMarker(home)
	if marker.Layout != CurrentLayout || marker.Backup != wantBackup || marker.UpgradedFrom != "0.28" ||
		!slices.Equal(marker.Problems, []string{"old problem"}) {
		t.Fatalf("marker = %+v", marker)
	}
	if !strings.Contains(readLegacyFile(t, filepath.Join(home, wantBackup, "report.md")), "project p2") {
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
	dirs := memoryDirsOf(filepath.Join(home, "data"))
	svc, err := dirs.open()
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = svc.Close() }()
	if _, err := svc.Reconcile(nil, nil); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(readLegacyFile(t, filepath.Join(dirs.project(projectID), "INDEX.md")), slug) {
		t.Fatalf("INDEX.md of %s does not list %s", projectID, slug)
	}
	results, err := svc.Search(context.Background(),
		memory.SearchRequest{Query: "walnut", ProjectID: projectID, RemoteHost: true})
	if err != nil {
		t.Fatal(err)
	}
	for _, r := range results {
		if r.Slug == slug && r.ProjectID == projectID && filepath.Dir(r.Path) == dirs.project(projectID) {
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
	assertMissing(t, filepath.Join(home, BackupsDirName))
}

func TestALayout1DevHomeLeavesTheEntriesOfTheDefaultHomeAlone(t *testing.T) {
	userHome := userHomeFor(t)
	devHome := filepath.Join(userHome, ".yishan-dev")
	realContext := filepath.Join(userHome, ".yishan", "contexts", "acme", "app")
	clone := filepath.Join(userHome, "code", "app")
	if err := os.MkdirAll(clone, 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(realContext, filepath.Join(clone, ".my-context")); err != nil {
		t.Fatal(err)
	}
	writeEntries(t, filepath.Join(realContext, "memory"), "squash-merge-on-main")
	writeLegacyDatabase(t, filepath.Join(devHome, "data"), clone)
	if err := writeMarker(devHome, Marker{Layout: 1}); err != nil {
		t.Fatal(err)
	}

	report := runUpgrade(t, devHome)

	if report.Status != StatusFresh || !exists(filepath.Join(realContext, "memory", "squash-merge-on-main.md")) {
		t.Fatalf("report = %+v, or the dev home moved the default home's entries", report)
	}
}

func TestRetryMovesTheProjectEntriesAnUpgradeCouldNot(t *testing.T) {
	userHome := userHomeFor(t)
	home := writeLayout1Home(t, userHome)
	// A different file where an entry goes makes the move of p1 fail.
	conflict := filepath.Join(home, "data", "memory", "projects", "p1", "squash-merge-on-main.md")
	writeLegacyFile(t, conflict, "other")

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
	assertMissing(t, filepath.Join(home, "contexts", "acme", "app", "memory"))
	if marker, _, _ := ReadMarker(home); len(marker.Problems) != 0 || marker.Layout != CurrentLayout {
		t.Fatalf("marker after the retry = %+v", marker)
	}
}

func TestLayout2PointsTheMemoryHistoryAndMarksAtTheNewDirectory(t *testing.T) {
	userHome := userHomeFor(t)
	home := writeLayout1Home(t, userHome)
	dirs := memoryDirsOf(filepath.Join(home, "data"))
	svc, err := dirs.open() // creates the memory tables, as a 0.28 daemon did
	if err != nil {
		t.Fatal(err)
	}
	_ = svc.Close()
	old := filepath.Join(home, "contexts", "acme", "app", "memory")
	execMemoryDB(t, dirs.index,
		`INSERT INTO memory_history (batch_id, at, actor, op, scope, project_id, dir, slug, after)
		VALUES ('b1', 1, 'user', 'create', 'project', 'p1', ?, 'squash-merge-on-main', 'x')`, old)
	execMemoryDB(t, dirs.index,
		`INSERT INTO memory_extraction_marks (source, key, mark, updated_at) VALUES ('curate', ?, '7', 1)`, old)

	runUpgrade(t, home)

	if got := queryMemoryDB(t, dirs.index, `SELECT dir FROM memory_history WHERE batch_id = 'b1'`); got !=
		dirs.project("p1") {
		t.Fatalf("history dir = %q", got)
	}
	if got := queryMemoryDB(t, dirs.index, `SELECT key FROM memory_extraction_marks WHERE mark = '7'`); got !=
		dirs.project("p1") {
		t.Fatalf("curation mark key = %q", got)
	}
}

func TestLayout2GoesOnAfterAnInterruptedMove(t *testing.T) {
	userHome := userHomeFor(t)
	home := writeLayout1Home(t, userHome)
	old := filepath.Join(home, "contexts", "acme", "app", "memory", "squash-merge-on-main.md")
	moved := filepath.Join(home, "data", "memory", "projects", "p1", "squash-merge-on-main.md")
	writeLegacyFile(t, moved, readLegacyFile(t, old)) // copied by a run that stopped before removing it

	report := runUpgrade(t, home)

	if len(report.Failed) != 0 || !exists(moved) {
		t.Fatalf("report = %+v", report)
	}
	assertMissing(t, filepath.Dir(old))
}

func TestLayout2LeavesADirectoryWithSubdirectories(t *testing.T) {
	userHome := userHomeFor(t)
	home := writeLayout1Home(t, userHome)
	legacy := filepath.Join(home, "contexts", "acme", "app", "memory")
	writeLegacyFile(t, filepath.Join(legacy, "drafts", "note.md"), "draft")

	report := runUpgrade(t, home)

	if len(report.Failed) != 1 || !strings.Contains(report.Failed[0], "not a file") {
		t.Fatalf("report = %+v", report)
	}
	if !exists(filepath.Join(legacy, "squash-merge-on-main.md")) {
		t.Fatal("a refused move touched the entries")
	}
}

func execMemoryDB(t *testing.T, path, statement string, args ...any) {
	t.Helper()
	database, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = database.Close() }()
	if _, err := database.Exec(statement, args...); err != nil {
		t.Fatal(err)
	}
}

func queryMemoryDB(t *testing.T, path, query string) string {
	t.Helper()
	database, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = database.Close() }()
	var value string
	if err := database.QueryRow(query).Scan(&value); err != nil {
		t.Fatal(err)
	}
	return value
}
