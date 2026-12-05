package history

import (
	"os"
	"path/filepath"
	"testing"
)

// touch writes a transcript holding only its session header.
func touch(t *testing.T, path, id string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(`{"type":"session","id":"`+id+`"}`+"\n"), 0o644); err != nil {
		t.Fatal(err)
	}
}

func TestFindChild_SubagentTranscriptsStayOutOfTheParentsDirectory(t *testing.T) {
	store := Store{Root: t.TempDir()}
	cwd := "/work/repo"
	parent := filepath.Join(store.DirFor(cwd), "2026-12-05T10-00-00-000Z_parent.jsonl")
	child := filepath.Join(store.ChildDir(cwd, "parent"), "2026-12-05T10-01-00-000Z_child.jsonl")
	touch(t, parent, "parent")
	touch(t, child, "child")

	if got, err := store.FindChild(cwd, "parent", "child"); err != nil || got != child {
		t.Fatalf("FindChild = %q, %v; want %q", got, err, child)
	}
	if got, err := store.FindTranscript(cwd, "child"); err != nil || got != "" {
		t.Fatalf("FindTranscript(child) = %q, %v; want none", got, err)
	}
	if got, err := store.FindByID("child"); err != nil || got != "" {
		t.Fatalf("FindByID(child) = %q, %v; want none", got, err)
	}
	if got, err := store.FindByID("parent"); err != nil || got != parent {
		t.Fatalf("FindByID(parent) = %q, %v; want %q", got, err, parent)
	}
	sessions, err := store.List(cwd)
	if err != nil {
		t.Fatal(err)
	}
	if len(sessions) != 1 || sessions[0].SessionID != "parent" {
		t.Fatalf("List = %+v, want only the parent", sessions)
	}
}

func TestFindChild_NoTranscriptYet(t *testing.T) {
	store := Store{Root: t.TempDir()}
	if got, err := store.FindChild("/work/repo", "parent", "child"); err != nil || got != "" {
		t.Fatalf("FindChild = %q, %v; want none", got, err)
	}
}
