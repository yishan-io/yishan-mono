package memory

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"yishan/apps/cli/internal/memory/entry"
	"yishan/apps/cli/internal/memory/index"
	"yishan/apps/cli/internal/memory/store"
)

// writeLegacyEntry writes an entry into the pre-0.30 directory of the
// fixture's context root, as 0.28 did: indexed and recorded in the history.
func writeLegacyEntry(t *testing.T, f *serviceFixture, slug string, batchID string) {
	t.Helper()
	legacy := LegacyEntryDir(f.contextRoot)
	e := entry.Entry{Slug: slug, Type: entry.TypeDecision, Title: "Legacy " + slug, Created: "2026-12-01",
		Updated: "2026-12-01", Status: entry.StatusActive, Body: "Kept since basil season."}
	if err := entry.Save(legacy, e); err != nil {
		t.Fatal(err)
	}
	dir := index.EntryDir{Dir: legacy, Scope: index.ScopeProject, ProjectID: "p1"}
	if err := f.svc.db.IndexEntryFile(entry.Path(legacy, slug), dir); err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	if _, err := f.svc.history.Record(ctx, store.Change{
		BatchID: batchID, At: f.today, Actor: ActorUser, Op: store.OpCreate, Scope: index.ScopeProject,
		ProjectID: "p1", Dir: legacy, Slug: slug, After: readFile(t, entry.Path(legacy, slug)),
	}); err != nil {
		t.Fatal(err)
	}
}

func TestMoveLegacyProjectEntries_MovesEntriesHistoryAndMarks(t *testing.T) {
	f := newServiceFixture(t)
	ctx := context.Background()
	legacy := LegacyEntryDir(f.contextRoot)
	writeLegacyEntry(t, f, "squash", "b1")
	writeLegacyEntry(t, f, "tags", "b2")
	if err := entry.WriteIndex(legacy, nil); err != nil {
		t.Fatal(err)
	}
	if err := f.svc.marks.Set(ctx, "curate", legacy, "7", f.today); err != nil {
		t.Fatal(err)
	}

	moved, err := f.svc.MoveLegacyProjectEntries(ctx, f.contextRoot, "p1")
	if err != nil || moved != 2 {
		t.Fatalf("MoveLegacyProjectEntries = %d, %v", moved, err)
	}
	if _, err := os.Stat(legacy); !os.IsNotExist(err) {
		t.Fatalf("the legacy directory is still there: %v", err)
	}
	indexFile := readFile(t, filepath.Join(f.projectDir, entry.IndexFileName))
	if !strings.Contains(indexFile, "squash") || !strings.Contains(indexFile, "tags") {
		t.Fatalf("INDEX.md = %s", indexFile)
	}
	results, err := f.svc.Search(ctx, SearchRequest{Query: "basil", ProjectID: "p1", RemoteHost: true})
	if err != nil || len(results) != 2 || filepath.Dir(results[0].Path) != f.projectDir {
		t.Fatalf("Search = %+v, %v", results, err)
	}
	if mark, err := f.svc.marks.Get(ctx, "curate", f.projectDir); err != nil || mark != "7" {
		t.Fatalf("curation mark = %q, %v", mark, err)
	}
	// An undo of a batch recorded before the move changes the new directory.
	if _, err := f.svc.Undo(ctx, "b1"); err != nil {
		t.Fatal(err)
	}
	if _, err := entry.Load(f.projectDir, "squash"); err == nil {
		t.Fatal("undo of the moved create left the entry")
	}

	if moved, err := f.svc.MoveLegacyProjectEntries(ctx, f.contextRoot, "p1"); err != nil || moved != 0 {
		t.Fatalf("second run = %d, %v", moved, err)
	}
}

func TestMoveLegacyProjectEntries_ResumesAndStopsAtAConflict(t *testing.T) {
	f := newServiceFixture(t)
	ctx := context.Background()
	writeLegacyEntry(t, f, "squash", "b1")
	writeLegacyEntry(t, f, "tags", "b2")
	legacy := LegacyEntryDir(f.contextRoot)
	// squash moved by an earlier, interrupted run; tags differs from a file
	// already in the new directory.
	if err := os.MkdirAll(f.projectDir, 0o755); err != nil {
		t.Fatal(err)
	}
	squash := readFile(t, entry.Path(legacy, "squash"))
	if err := os.WriteFile(entry.Path(f.projectDir, "squash"), []byte(squash), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(entry.Path(f.projectDir, "tags"), []byte("other"), 0o644); err != nil {
		t.Fatal(err)
	}

	if _, err := f.svc.MoveLegacyProjectEntries(ctx, f.contextRoot, "p1"); err == nil ||
		!strings.Contains(err.Error(), "other content") {
		t.Fatalf("MoveLegacyProjectEntries = %v, want a conflict", err)
	}
	if _, err := os.Stat(entry.Path(legacy, "squash")); !os.IsNotExist(err) {
		t.Fatalf("the already moved squash is still in the legacy directory: %v", err)
	}
	if readFile(t, entry.Path(legacy, "tags")) == "other" {
		t.Fatal("the conflicting file was overwritten")
	}
}

func TestMoveLegacyProjectEntries_RefusesADirectoryWithSubdirectories(t *testing.T) {
	f := newServiceFixture(t)
	writeLegacyEntry(t, f, "squash", "b1")
	if err := os.MkdirAll(filepath.Join(LegacyEntryDir(f.contextRoot), "drafts"), 0o755); err != nil {
		t.Fatal(err)
	}
	if _, err := f.svc.MoveLegacyProjectEntries(context.Background(), f.contextRoot, "p1"); err == nil {
		t.Fatal("moved a directory holding a subdirectory")
	}
	if _, err := os.Stat(entry.Path(LegacyEntryDir(f.contextRoot), "squash")); err != nil {
		t.Fatalf("a refused move touched the entries: %v", err)
	}
}
