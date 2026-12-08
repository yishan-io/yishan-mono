package layout2

import (
	"database/sql"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"yishan/apps/cli/internal/upgrade/layouts"
	"yishan/apps/cli/internal/upgrade/layouts/layouttest"
)

func projectDir(home, projectID string) string {
	return filepath.Join(home, "data", "memory", "projects", projectID)
}

func TestStepMovesTheEntriesOfEachProject(t *testing.T) {
	home := layouttest.WriteLayout1Home(t, layouttest.UserHome(t))
	plan, err := Step.Plan(home)
	if err != nil || plan.Empty() || len(plan.Describe()) != 2 {
		t.Fatalf("plan = %+v, %v", plan, err)
	}
	backup := &layouttest.Backup{}
	report := &layouttest.Report{}

	if err := plan.Apply(t.Context(), backup, report); err != nil {
		t.Fatal(err)
	}

	if len(report.FailLines) != 0 || len(report.DoneLines) != 2 ||
		!strings.Contains(report.DoneLines[0], "moved 1 memory entries of project p1") {
		t.Fatalf("report = %+v", report)
	}
	for _, path := range []string{
		filepath.Join(projectDir(home, "p1"), "squash-merge-on-main.md"),
		filepath.Join(projectDir(home, "p2"), "release-from-tags.md"),
	} {
		if !layouts.Exists(path) {
			t.Errorf("%s is missing", path)
		}
	}
	// The daemon writes INDEX.md again when it indexes the new directory.
	layouttest.AssertMissing(t, filepath.Join(projectDir(home, "p1"), "INDEX.md"))
	layouttest.AssertMissing(t, filepath.Join(home, "contexts", "acme", "app", "memory"))
	layouttest.AssertMissing(t, filepath.Join(home, "contexts", "p2", "memory"))
	for _, path := range []string{
		filepath.Join(home, "data", "memory", "memory.db"), projectDir(home, "p1"), projectDir(home, "p2"),
		filepath.Join(home, "contexts", "acme", "app", "memory"),
	} {
		if !slices.Contains(backup.Saved, path) {
			t.Errorf("%s was not backed up: %q", path, backup.Saved)
		}
	}
	if again, _ := Step.Plan(home); !again.Empty() {
		t.Fatalf("a second plan = %+v", again)
	}
}

func TestStepLeavesTheEntriesOfTheDefaultHomeToIt(t *testing.T) {
	userHome := layouttest.UserHome(t)
	devHome := filepath.Join(userHome, ".yishan-dev")
	realContext := filepath.Join(userHome, ".yishan", "contexts", "acme", "app")
	clone := filepath.Join(userHome, "code", "app")
	layouttest.Symlink(t, realContext, filepath.Join(clone, ".my-context"))
	layouttest.WriteEntries(t, filepath.Join(realContext, "memory"), "squash-merge-on-main")
	layouttest.WriteDatabase(t, filepath.Join(devHome, "data"), clone)

	if plan, err := Step.Plan(devHome); err != nil || !plan.Empty() {
		t.Fatalf("the dev home plans to move the default home's entries: %+v, %v", plan, err)
	}
}

func TestStepPointsTheMemoryHistoryAndMarksAtTheNewDirectory(t *testing.T) {
	home := layouttest.WriteLayout1Home(t, layouttest.UserHome(t))
	memoryDB := filepath.Join(home, "data", "memory", "memory.db")
	old := filepath.Join(home, "contexts", "acme", "app", "memory")
	execSQL(t, memoryDB, `CREATE TABLE memory_history (batch_id TEXT, project_id TEXT, dir TEXT, slug TEXT)`)
	execSQL(t, memoryDB, `CREATE TABLE memory_extraction_marks (source TEXT, key TEXT, mark TEXT,
		PRIMARY KEY (source, key))`)
	execSQL(t, memoryDB, `INSERT INTO memory_history VALUES ('b1', 'p1', ?, 'squash-merge-on-main')`, old)
	execSQL(t, memoryDB, `INSERT INTO memory_extraction_marks VALUES ('curate', ?, '7')`, old)

	layouttest.Apply(t, Step, home)

	if got := querySQL(t, memoryDB, `SELECT dir FROM memory_history WHERE batch_id = 'b1'`); got !=
		projectDir(home, "p1") {
		t.Fatalf("history dir = %q", got)
	}
	if got := querySQL(t, memoryDB, `SELECT key FROM memory_extraction_marks WHERE mark = '7'`); got !=
		projectDir(home, "p1") {
		t.Fatalf("curation mark key = %q", got)
	}
}

func TestStepGoesOnAfterAnInterruptedMove(t *testing.T) {
	home := layouttest.WriteLayout1Home(t, layouttest.UserHome(t))
	old := filepath.Join(home, "contexts", "acme", "app", "memory", "squash-merge-on-main.md")
	moved := filepath.Join(projectDir(home, "p1"), "squash-merge-on-main.md")
	// copied by a run that stopped before removing it
	layouttest.WriteFile(t, moved, layouttest.ReadFile(t, old))

	if report := layouttest.Apply(t, Step, home); len(report.FailLines) != 0 {
		t.Fatalf("report = %+v", report)
	}
	layouttest.AssertMissing(t, filepath.Dir(old))
}

func TestStepLeavesADirectoryWithSubdirectories(t *testing.T) {
	home := layouttest.WriteLayout1Home(t, layouttest.UserHome(t))
	legacy := filepath.Join(home, "contexts", "acme", "app", "memory")
	layouttest.WriteFile(t, filepath.Join(legacy, "drafts", "note.md"), "draft")

	report := layouttest.Apply(t, Step, home)

	if len(report.FailLines) != 1 || !strings.Contains(report.FailLines[0], "not a file") {
		t.Fatalf("report = %+v", report)
	}
	if !layouts.Exists(filepath.Join(legacy, "squash-merge-on-main.md")) {
		t.Fatal("a refused move touched the entries")
	}
}

func TestRetryMovesWhatTheStepCouldNot(t *testing.T) {
	home := layouttest.WriteLayout1Home(t, layouttest.UserHome(t))
	// A different file where an entry goes makes the move of p1 fail.
	conflict := filepath.Join(projectDir(home, "p1"), "squash-merge-on-main.md")
	layouttest.WriteFile(t, conflict, "other")

	report := layouttest.Apply(t, Step, home)

	if len(report.FailLines) != 1 || !strings.Contains(report.FailLines[0], "other content") {
		t.Fatalf("report = %+v, want the p1 move not done", report)
	}
	if err := os.Remove(conflict); err != nil {
		t.Fatal(err)
	}
	retried := &layouttest.Report{}
	Step.Retry(t.Context(), home, &layouttest.Backup{}, retried)
	if len(retried.FailLines) != 0 || !layouts.Exists(conflict) {
		t.Fatalf("retry = %+v", retried)
	}
	layouttest.AssertMissing(t, filepath.Join(home, "contexts", "acme", "app", "memory"))
}

func execSQL(t *testing.T, path, statement string, args ...any) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		t.Fatal(err)
	}
	database, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = database.Close() }()
	if _, err := database.Exec(statement, args...); err != nil {
		t.Fatal(err)
	}
}

func querySQL(t *testing.T, path, query string) string {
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
