package index

import (
	"errors"
	"os"
	"path/filepath"
	"testing"

	"yishan/apps/cli/internal/memory/entry"
)

func saveTestEntry(t *testing.T, dir string, slug string, body string) string {
	t.Helper()
	e := entry.Entry{
		Slug: slug, Type: entry.TypeDecision, Title: "Title of " + slug, Created: "2026-12-01",
		Updated: "2026-12-01", Status: entry.StatusActive, Body: body,
	}
	if err := entry.Save(dir, e); err != nil {
		t.Fatal(err)
	}
	return entry.Path(dir, slug)
}

func TestReconcile_IndexesEntriesOfEveryScope(t *testing.T) {
	db := openTestDB(t)
	contextRoot, err := filepath.EvalSymlinks(t.TempDir()) // reconcile resolves the context link
	if err != nil {
		t.Fatal(err)
	}
	worktree := workspaceWithContext(t, contextRoot)
	project := ProjectEntryDir(t.TempDir(), "p1")
	user := EntryDir{Dir: t.TempDir(), Scope: ScopeUser}
	projectPath := saveTestEntry(t, project.Dir, "squash", "project marigold")
	userPath := saveTestEntry(t, user.Dir, "tone", "user marigold")
	legacyPath := saveTestEntry(t, filepath.Join(contextRoot, LegacyEntryDirName), "old", "legacy marigold")
	if err := os.WriteFile(filepath.Join(project.Dir, entry.IndexFileName), []byte("marigold"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(user.Dir, "broken.md"), []byte("marigold"), 0o644); err != nil {
		t.Fatal(err)
	}

	result, err := db.Reconcile(ReconcileInput{
		Workspaces: []WorkspaceRef{{WorktreePath: worktree, ProjectID: "p1"}}, EntryDirs: []EntryDir{user, project},
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(result.Invalid) != 1 {
		t.Fatalf("Invalid = %v, want broken.md", result.Invalid)
	}
	assertEntryRow(t, db, projectPath, ScopeProject, "p1")
	assertEntryRow(t, db, userPath, ScopeUser, "")
	assertIndexed(t, db, filepath.Join(project.Dir, entry.IndexFileName), false)
	assertIndexed(t, db, legacyPath, false)
}

func TestIndexEntryFile_FollowsTheFile(t *testing.T) {
	db := openTestDB(t)
	dir := EntryDir{Dir: t.TempDir(), Scope: ScopeUser}
	path := saveTestEntry(t, dir.Dir, "tone", "first body")
	if err := db.IndexEntryFile(path, dir); err != nil {
		t.Fatal(err)
	}
	assertEntryRow(t, db, path, ScopeUser, "")

	if err := os.WriteFile(path, []byte("no frontmatter"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := db.IndexEntryFile(path, dir); !errors.Is(err, entry.ErrInvalid) {
		t.Fatalf("IndexEntryFile(broken) = %v, want ErrInvalid", err)
	}
	assertIndexed(t, db, path, false)

	saveTestEntry(t, dir.Dir, "tone", "second body")
	if err := db.IndexEntryFile(path, dir); err != nil {
		t.Fatal(err)
	}
	if err := os.Remove(path); err != nil {
		t.Fatal(err)
	}
	if err := db.IndexEntryFile(path, dir); err != nil {
		t.Fatal(err)
	}
	assertIndexed(t, db, path, false)
	if err := db.IndexEntryFile(filepath.Join(dir.Dir, entry.IndexFileName), dir); err != nil {
		t.Fatalf("IndexEntryFile(INDEX.md) = %v", err)
	}
}

func TestIsLegacyEntryPath(t *testing.T) {
	root := "/ctx"
	cases := map[string]bool{
		"/ctx/memory/rule.md": true, "/ctx/memory/sub/rule.md": true, "/ctx/rule.md": false,
		"/ctx/memory-notes/rule.md": false,
	}
	for path, want := range cases {
		if got := IsLegacyEntryPath(path, root); got != want {
			t.Errorf("IsLegacyEntryPath(%q) = %t, want %t", path, got, want)
		}
	}
	if IsLegacyEntryPath("/ctx/memory/rule.md", "") {
		t.Error("IsLegacyEntryPath without a context root must be false")
	}
}

func assertEntryRow(t *testing.T, db *DB, path string, scope string, projectID string) {
	t.Helper()
	row, found, err := db.GetByPath(path)
	if err != nil || !found {
		t.Fatalf("GetByPath(%s) = %t, %v", path, found, err)
	}
	if row.Source != SourceEntry || row.Scope != scope || row.ProjectID != projectID ||
		row.Status != string(entry.StatusActive) || row.Slug == "" || row.Title == "" || row.Type != "decision" {
		t.Fatalf("entry row = %+v", row)
	}
}
