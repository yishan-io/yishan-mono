package store

import (
	"testing"
	"time"

	"yishan/apps/cli/internal/platform/sqlite"
	"yishan/apps/cli/internal/sandbox"
)

func newTestStore(t *testing.T) *Writes {
	t.Helper()
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	if err := sqlite.Migrate(database); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	return NewWrites(database)
}

func write(folder, project string, at time.Time) sandbox.Write {
	return sandbox.Write{OwnerKind: sandbox.OwnerChat, SessionID: "s", ProjectID: project, WorkspaceID: "w",
		Program: "sh", Folder: folder, Path: folder + "/a", Count: 2, LastAt: at.UTC().Truncate(time.Millisecond)}
}

func TestWrites_MergesSameGroupAndDropsOldOnes(t *testing.T) {
	store, now := newTestStore(t), time.Now()
	for _, batch := range [][]sandbox.Write{
		{write("/x", "p", now.Add(-time.Hour)), write("/old", "p", now.Add(-maxAge-time.Hour))},
		{write("/x", "p", now), write("/y", "q", now.Add(-time.Minute))},
	} {
		if err := store.Add(t.Context(), batch); err != nil {
			t.Fatal(err)
		}
	}
	all, err := store.List(t.Context(), sandbox.ListWritesParams{})
	if err != nil || len(all) != 2 || all[0].Folder != "/x" || all[1].Folder != "/y" {
		t.Fatalf("got %+v, %v, want /x then /y", all, err)
	}
	want := write("/x", "p", now)
	want.Count = 4
	if all[0] != want {
		t.Fatalf("got %+v, want %+v", all[0], want)
	}
}

func TestWrites_FiltersAndClearsByProject(t *testing.T) {
	store, now := newTestStore(t), time.Now()
	if err := store.Add(t.Context(), []sandbox.Write{write("/x", "p", now), write("/y", "q", now)}); err != nil {
		t.Fatal(err)
	}
	if err := store.Clear(t.Context(), "p"); err != nil {
		t.Fatal(err)
	}
	if left, err := store.List(t.Context(), sandbox.ListWritesParams{ProjectID: "p"}); err != nil || len(left) != 0 {
		t.Fatalf("got %+v, %v, want none of project p", left, err)
	}
	if left, err := store.List(t.Context(), sandbox.ListWritesParams{ProjectID: "q"}); err != nil || len(left) != 1 {
		t.Fatalf("got %+v, %v, want project q kept", left, err)
	}
	if err := store.Clear(t.Context(), ""); err != nil {
		t.Fatal(err)
	}
	if left, err := store.List(t.Context(), sandbox.ListWritesParams{}); err != nil || len(left) != 0 {
		t.Fatalf("got %+v, %v, want none", left, err)
	}
}

func TestWrites_DismissesABlockedFolderOfOneSession(t *testing.T) {
	store, now := newTestStore(t), time.Now()
	blocked := write("/x", "p", now)
	blocked.Blocked = true
	other := blocked
	other.SessionID = "other"
	if err := store.Add(t.Context(), []sandbox.Write{blocked, other, write("/x", "p", now)}); err != nil {
		t.Fatal(err)
	}
	if err := store.Dismiss(t.Context(), "s", "/x"); err != nil {
		t.Fatal(err)
	}
	blocked.LastAt = now.Add(time.Second).UTC().Truncate(time.Millisecond)
	if err := store.Add(t.Context(), []sandbox.Write{blocked}); err != nil { // blocked again after the answer
		t.Fatal(err)
	}
	got, err := store.List(t.Context(), sandbox.ListWritesParams{SessionID: "s"})
	if err != nil || len(got) != 2 {
		t.Fatalf("got %+v, %v, want the session's two writes", got, err)
	}
	if !got[0].Blocked || !got[0].Dismissed || got[0].Count != 4 || got[1].Dismissed {
		t.Errorf("got %+v, want only the blocked one dismissed, and still counted", got)
	}
	if others, _ := store.List(t.Context(), sandbox.ListWritesParams{SessionID: "other"}); len(others) != 1 ||
		others[0].Dismissed {
		t.Errorf("another session's write: %+v", others)
	}
}
