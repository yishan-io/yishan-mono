package summarize

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	memoryfile "yishan/apps/cli/internal/memory/file"
)

func TestMergeAndWrite_KeepsEntryStoredBeforeTheSummarizerLock(t *testing.T) {
	isolateMemoryTestHome(t)
	projectRoot := newMemoryTestProject(t)
	memoryPath := filepath.Join(mustResolveMemoryRoot(t, projectRoot), "MEMORY.md")
	if _, err := memoryfile.StoreMemoryEntry(
		projectRoot,
		memoryfile.MemorySectionDecisions,
		"Initial decision.",
		"2026-11-11",
	); err != nil {
		t.Fatal(err)
	}
	staleContent := readMemoryTestFile(t, memoryPath)
	if _, err := memoryfile.StoreMemoryEntry(
		projectRoot,
		memoryfile.MemorySectionDecisions,
		"Concurrent decision.",
		"2026-11-12",
	); err != nil {
		t.Fatal(err)
	}
	if _, err := mergeAndWrite(memoryPath, staleContent, extractedKnowledge{
		DurableDiscoveries: []string{"[Invariant] 2026-11-12 — summarizer discovery."},
	}, ""); err != nil {
		t.Fatalf("mergeAndWrite: %v", err)
	}
	content := readMemoryTestFile(t, memoryPath)
	assertContains(t, content, "Concurrent decision.")
	assertContains(t, content, "[Invariant] 2026-11-12 — summarizer discovery.")
}

func TestMergeAndWrite_PreservesMultilineStoredEntry(t *testing.T) {
	isolateMemoryTestHome(t)
	projectRoot := newMemoryTestProject(t)
	multiline := "[Workflow Trap] 2026-11-12 — Closing a tab stops the process.\nWhy: the process lives with the tab."
	if _, err := memoryfile.StoreMemoryEntry(
		projectRoot,
		memoryfile.MemorySectionDiscoveries,
		multiline,
		"2026-11-12",
	); err != nil {
		t.Fatalf("StoreMemoryEntry: %v", err)
	}
	memoryPath := filepath.Join(mustResolveMemoryRoot(t, projectRoot), "MEMORY.md")
	currentContent := readMemoryTestFile(t, memoryPath)
	if _, err := mergeAndWrite(memoryPath, currentContent, extractedKnowledge{
		LockedDecisions: []string{"2026-11-12 — Summarizer decision."},
	}, ""); err != nil {
		t.Fatalf("mergeAndWrite: %v", err)
	}
	content := readMemoryTestFile(t, memoryPath)
	assertContains(t, content, "Closing a tab stops the process.\nWhy: the process lives with the tab.")
	assertContains(t, content, "2026-11-12 — Summarizer decision.")
}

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

func mustResolveMemoryRoot(t *testing.T, projectRoot string) string {
	t.Helper()
	memoryRoot, err := memoryfile.ResolveProjectMemoryRoot(projectRoot)
	if err != nil {
		t.Fatalf("ResolveProjectMemoryRoot: %v", err)
	}
	return memoryRoot
}

func readMemoryTestFile(t *testing.T, path string) string {
	t.Helper()
	content, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read %s: %v", path, err)
	}
	return string(content)
}

func assertContains(t *testing.T, content string, want string) {
	t.Helper()
	if !strings.Contains(content, want) {
		t.Fatalf("content does not contain %q:\n%s", want, content)
	}
}
