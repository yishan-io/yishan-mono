package memory

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	memoryfile "yishan/apps/cli/internal/memory/file"

	"yishan/apps/cli/internal/memory/index"
)

func isolateMemoryTestHome(t *testing.T) string {
	t.Helper()
	homeDirectory := t.TempDir()
	t.Setenv("HOME", homeDirectory)
	t.Setenv("USERPROFILE", homeDirectory)
	return homeDirectory
}

func newMemoryTestProject(t *testing.T) string {
	t.Helper()
	projectRoot := t.TempDir()
	if err := os.MkdirAll(filepath.Join(projectRoot, ".my-context"), 0o755); err != nil {
		t.Fatal(err)
	}
	return projectRoot
}

func TestStoreMemoryEntry_IsSearchableAfterExplicitReconcile(t *testing.T) {
	isolateMemoryTestHome(t)
	projectRoot := newMemoryTestProject(t)
	if _, err := memoryfile.StoreMemoryEntry(projectRoot, memoryfile.MemorySectionDecisions,
		"Deliver the CLI capabilities before MCP wrappers.", "2026-11-12"); err != nil {
		t.Fatalf("StoreMemoryEntry: %v", err)
	}
	db, err := index.OpenDB(filepath.Join(t.TempDir(), "memory.db"))
	if err != nil {
		t.Fatalf("index.OpenDB: %v", err)
	}
	defer db.Close()
	before, err := db.SearchMemory(index.SearchInput{Query: "capabilities", ProjectID: "project-1", Scope: "project"})
	if err != nil {
		t.Fatalf("SearchMemory before reconcile: %v", err)
	}
	if len(before) != 0 {
		t.Fatalf("search before reconcile returned %#v", before)
	}
	refs := []index.WorkspaceRef{{WorktreePath: projectRoot, ProjectID: "project-1"}}
	if _, err := db.ReconcileWithTaskContexts(refs, filepath.Join(t.TempDir(), "global"), nil); err != nil {
		t.Fatalf("ReconcileWithTaskContexts: %v", err)
	}
	results, err := db.SearchMemory(index.SearchInput{Query: "capabilities", ProjectID: "project-1", Scope: "project"})
	if err != nil {
		t.Fatalf("SearchMemory: %v", err)
	}
	if len(results) == 0 || !strings.HasSuffix(results[0].Path, "MEMORY.md") {
		t.Fatalf("search results = %#v", results)
	}
}
