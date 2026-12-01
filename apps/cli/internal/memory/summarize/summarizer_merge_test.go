package summarize

import (
	"path/filepath"
	"testing"

	memoryfile "yishan/apps/cli/internal/memory/file"
)

func TestMergeAndWrite_KeepsEntryStoredBeforeTheSummarizerLock(t *testing.T) {
	isolateMemoryTestHome(t)
	projectRoot := newMemoryTestProject(t)
	memoryPath := filepath.Join(mustResolveMemoryRoot(t, projectRoot), "MEMORY.md")
	if _, err := memoryfile.StoreEntry(
		projectRoot,
		memoryfile.SectionDecisions,
		"Initial decision.",
		"2026-11-11",
	); err != nil {
		t.Fatal(err)
	}
	staleContent := readMemoryTestFile(t, memoryPath)
	if _, err := memoryfile.StoreEntry(
		projectRoot,
		memoryfile.SectionDecisions,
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
	if _, err := memoryfile.StoreEntry(
		projectRoot,
		memoryfile.SectionDiscoveries,
		multiline,
		"2026-11-12",
	); err != nil {
		t.Fatalf("StoreEntry: %v", err)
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
