package memory

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"yishan/apps/cli/internal/memory/entry"
	"yishan/apps/cli/internal/memory/store"
)

func readFile(t *testing.T, path string) string {
	t.Helper()
	data, err := os.ReadFile(path)
	if err != nil && !os.IsNotExist(err) {
		t.Fatal(err)
	}
	return string(data)
}

func TestUndo_RestoresAnUpdateByteForByte(t *testing.T) {
	f := newServiceFixture(t)
	ctx := context.Background()
	saved, _ := f.svc.Save(ctx, saveRequest(userTarget, "Reply tone"))
	path := entry.Path(filepath.Join(f.home, "memory"), saved.Slug)
	original := readFile(t, path)

	update := saveRequest(userTarget, "Reply tone, revised")
	update.Slug = saved.Slug
	if _, err := f.svc.Save(ctx, update); err != nil {
		t.Fatal(err)
	}
	changes, err := f.svc.History(ctx, userTarget, 0, 0)
	if err != nil || len(changes) != 2 || changes[0].Op != store.OpUpdate || changes[1].Op != store.OpCreate ||
		changes[0].Actor != ActorUser {
		t.Fatalf("History = %+v, %v", changes, err)
	}

	undoBatch, err := f.svc.Undo(ctx, changes[0].BatchID)
	if err != nil {
		t.Fatal(err)
	}
	if got := readFile(t, path); got != original {
		t.Fatalf("restored file =\n%s\nwant\n%s", got, original)
	}
	if _, err := f.svc.Undo(ctx, changes[0].BatchID); !errors.Is(err, ErrNothingToUndo) {
		t.Fatalf("second Undo = %v, want ErrNothingToUndo", err)
	}
	after, _ := f.svc.History(ctx, userTarget, 0, 0)
	if after[0].Op != store.OpUndo || after[0].BatchID != undoBatch || after[0].Undoes != changes[0].ID ||
		after[1].UndoneBy != after[0].ID {
		t.Fatalf("History after Undo = %+v", after)
	}
}

func TestUndo_RevertsAWholeBatch(t *testing.T) {
	f := newServiceFixture(t)
	ctx := context.Background()
	old, _ := f.svc.Save(ctx, saveRequest(projectTarget, "Merge commits on main"))
	dir := filepath.Join(f.contextRoot, "memory")
	oldContent := readFile(t, entry.Path(dir, old.Slug))

	curation := Origin{Actor: ActorCuration, BatchID: NewBatchID()}
	req := saveRequest(projectTarget, "Squash merge on main")
	req.Origin = curation
	replacement, err := f.svc.Save(ctx, req)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := f.svc.Supersede(ctx, curation, projectTarget, old.Slug, replacement.Slug); err != nil {
		t.Fatal(err)
	}

	if _, err := f.svc.Undo(ctx, curation.BatchID); err != nil {
		t.Fatal(err)
	}
	if readFile(t, entry.Path(dir, old.Slug)) != oldContent {
		t.Fatal("superseded entry not restored")
	}
	if _, err := os.Stat(entry.Path(dir, replacement.Slug)); !os.IsNotExist(err) {
		t.Fatalf("created entry not removed: %v", err)
	}
	if index := readFile(t, filepath.Join(dir, entry.IndexFileName)); strings.Contains(index, replacement.Slug) {
		t.Fatalf("INDEX.md still lists the undone entry:\n%s", index)
	}
	results, err := f.svc.Search(ctx, SearchRequest{Query: "squash", ProjectID: "p1"})
	if err != nil || len(results) != 0 {
		t.Fatalf("Search after Undo = %+v, %v", results, err)
	}
}

func TestUndo_RefusesWhenTheFileChangedSince(t *testing.T) {
	f := newServiceFixture(t)
	ctx := context.Background()
	saved, _ := f.svc.Save(ctx, saveRequest(userTarget, "Reply tone"))
	path := entry.Path(filepath.Join(f.home, "memory"), saved.Slug)
	saved.Body = "Edited by hand after the save."
	if err := entry.Save(filepath.Join(f.home, "memory"), saved); err != nil {
		t.Fatal(err)
	}
	edited := readFile(t, path)
	changes, _ := f.svc.History(ctx, userTarget, 0, 0)

	if _, err := f.svc.Undo(ctx, changes[0].BatchID); !errors.Is(err, ErrUndoConflict) {
		t.Fatalf("Undo = %v, want ErrUndoConflict", err)
	}
	if readFile(t, path) != edited {
		t.Fatal("a refused Undo changed the file")
	}
}

func TestUndo_BringsBackADeletedEntry(t *testing.T) {
	f := newServiceFixture(t)
	ctx := context.Background()
	saved, _ := f.svc.Save(ctx, saveRequest(orgTarget, "Review rule"))
	path := entry.Path(filepath.Join(f.home, "orgs", "o1", "memory"), saved.Slug)
	content := readFile(t, path)
	if err := f.svc.Delete(ctx, userOrigin, orgTarget, saved.Slug); err != nil {
		t.Fatal(err)
	}
	changes, _ := f.svc.History(ctx, orgTarget, 0, 1)
	if len(changes) != 1 || changes[0].Op != store.OpDelete {
		t.Fatalf("History = %+v", changes)
	}
	if _, err := f.svc.Undo(ctx, changes[0].BatchID); err != nil {
		t.Fatal(err)
	}
	if readFile(t, path) != content {
		t.Fatal("deleted entry not restored")
	}
}
