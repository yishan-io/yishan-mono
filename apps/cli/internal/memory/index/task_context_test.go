package index

import (
	"os"
	"path/filepath"
	"testing"

	"yishan/apps/cli/internal/platform/config"
)

func TestReconcileWithTaskContexts_IndexesOnlySupportedDocuments(t *testing.T) {
	db := openTestDB(t)
	contextRoot := canonicalTempDir(t)
	taskRoot := filepath.Join(contextRoot, taskContextDirectory, "task-1")
	writeTaskContextFixture(t, taskRoot)
	nestedPath := filepath.Join(contextRoot, architectureDir, taskContextDirectory, "design.md")
	if err := os.MkdirAll(filepath.Dir(nestedPath), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(nestedPath, []byte("nested architecture context"), 0o644); err != nil {
		t.Fatal(err)
	}

	workspace := WorkspaceRef{WorktreePath: workspaceWithContext(t, contextRoot), ProjectID: "project-1"}
	task := TaskContextRef{Directory: taskRoot, TaskID: "task-1", TaskTitle: "Index task", ProjectID: "project-1"}
	input := ReconcileInput{Workspaces: []WorkspaceRef{workspace}, TaskContexts: []TaskContextRef{task}}
	result, err := db.Reconcile(input)
	if err != nil {
		t.Fatal(err)
	}
	if result.Inserted != 5 {
		t.Fatalf("inserted = %d, want task documents, Memory, and nested architecture", result.Inserted)
	}
	assertIndexed(t, db, filepath.Join(taskRoot, "plan.md"), true)
	assertIndexed(t, db, filepath.Join(taskRoot, "notes.md"), true)
	assertIndexed(t, db, filepath.Join(taskRoot, "outcome.md"), true)
	assertIndexed(t, db, filepath.Join(taskRoot, "task.md"), false)
	assertIndexed(t, db, filepath.Join(taskRoot, "research", "detail.md"), false)
	canonicalNestedPath, err := filepath.EvalSymlinks(nestedPath)
	if err != nil {
		t.Fatal(err)
	}
	assertIndexed(t, db, canonicalNestedPath, true)
}

func TestReconcileWithTaskContexts_SkipsOrphanTopLevelTaskContext(t *testing.T) {
	db := openTestDB(t)
	contextRoot := t.TempDir()
	orphanRoot := filepath.Join(contextRoot, taskContextDirectory, "orphan-task")
	writeTaskContextFixture(t, orphanRoot)
	nestedPath := filepath.Join(contextRoot, architectureDir, taskContextDirectory, "design.md")
	if err := os.MkdirAll(filepath.Dir(nestedPath), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(nestedPath, []byte("nested task-context design"), 0o644); err != nil {
		t.Fatal(err)
	}

	if _, err := db.Reconcile(ReconcileInput{
		Workspaces: []WorkspaceRef{{WorktreePath: workspaceWithContext(t, contextRoot), ProjectID: "project-1"}},
	}); err != nil {
		t.Fatal(err)
	}
	for _, relativePath := range []string{
		"plan.md",
		"notes.md",
		"outcome.md",
		"task.md",
		filepath.Join("research", "detail.md"),
	} {
		assertIndexed(t, db, filepath.Join(orphanRoot, relativePath), false)
	}
	canonicalNestedPath, err := filepath.EvalSymlinks(nestedPath)
	if err != nil {
		t.Fatal(err)
	}
	assertIndexed(t, db, canonicalNestedPath, true)
}

func TestPurgeUnregisteredTaskContexts_PurgesOnlyUnregisteredTaskContextRows(t *testing.T) {
	db := openTestDB(t)
	projectRoot := canonicalTempDir(t)
	globalRoot := canonicalTempDir(t)
	if err := os.WriteFile(filepath.Join(projectRoot, "plan.md"), []byte("project purge phrase"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(globalRoot, "plan.md"), []byte("global retention phrase"), 0o644); err != nil {
		t.Fatal(err)
	}
	refs := []TaskContextRef{
		{Directory: projectRoot, TaskID: "project-task", ProjectID: "project-1"},
		{Directory: globalRoot, TaskID: "global-task"},
	}
	if _, err := db.Reconcile(ReconcileInput{TaskContexts: refs}); err != nil {
		t.Fatal(err)
	}
	if err := db.PurgeUnregisteredTaskContexts(refs[1:]); err != nil {
		t.Fatal(err)
	}
	projectResults, err := db.SearchMemory(SearchInput{Query: "project purge", Limit: 10})
	if err != nil || len(projectResults) != 0 {
		t.Fatalf("purged project results = %#v, %v", projectResults, err)
	}
	if _, found, getErr := db.GetByPath(filepath.Join(globalRoot, "plan.md")); getErr != nil || !found {
		t.Fatalf("global path after replacement found = %t, %v", found, getErr)
	}
	globalResults, err := db.SearchMemory(SearchInput{Query: "global retention", Limit: 10})
	if err != nil || len(globalResults) != 1 || globalResults[0].TaskID != "global-task" {
		t.Fatalf("retained global results = %#v, %v", globalResults, err)
	}
}

func TestSearch_TaskContextAttributionAndMetadataFTSIsolation(t *testing.T) {
	db := openTestDB(t)
	taskRoot := canonicalTempDir(t)
	if err := os.WriteFile(
		filepath.Join(taskRoot, "plan.md"),
		[]byte("quartz implementation detail"),
		0o644,
	); err != nil {
		t.Fatal(err)
	}
	ref := TaskContextRef{
		Directory: taskRoot,
		TaskID:    "task-7",
		TaskTitle: "Unsearchable title",
		ProjectID: "project-7",
	}
	if _, err := db.Reconcile(ReconcileInput{TaskContexts: []TaskContextRef{ref}}); err != nil {
		t.Fatal(err)
	}

	results, err := db.SearchMemory(SearchInput{Query: "quartz", ProjectID: "project-7", Limit: 10})
	if err != nil {
		t.Fatal(err)
	}
	if len(results) != 1 {
		t.Fatalf("results = %#v", results)
	}
	result := results[0]
	if result.Source != SourceTaskContext || result.TaskID != ref.TaskID || result.TaskTitle != ref.TaskTitle ||
		result.DocumentType != "plan" || result.Path != filepath.Join(taskRoot, "plan.md") {
		t.Fatalf("attributed result = %#v", result)
	}
	titleResults, err := db.SearchMemory(SearchInput{Query: "Unsearchable", Limit: 10})
	if err != nil {
		t.Fatal(err)
	}
	if len(titleResults) != 0 {
		t.Fatalf("Local Task title leaked into Memory FTS: %#v", titleResults)
	}
}

func TestSearch_ExistingMemoryResultShapeIsPreserved(t *testing.T) {
	db := openTestDB(t)
	if err := db.UpsertFile(memoryFile{
		Path: "/ctx/MEMORY.md", ProjectPath: "/ctx", Type: FileTypeDoc,
		Body: "existing heliotrope memory", Fingerprint: "fp", IndexedAt: 1,
	}); err != nil {
		t.Fatal(err)
	}
	results, err := db.SearchMemory(SearchInput{Query: "heliotrope", Limit: 10})
	if err != nil || len(results) != 1 {
		t.Fatalf("Search = %#v, %v", results, err)
	}
	result := results[0]
	if result.Path != "/ctx/MEMORY.md" || result.Source != SourceDoc || result.TaskID != "" || result.TaskTitle != "" ||
		result.DocumentType != "" {
		t.Fatalf("existing Memory result changed: %#v", result)
	}
}

// canonicalTempDir is a temp directory without symlinks in its path (macOS
// links /var to /private/var), the spelling task documents are indexed under.
func canonicalTempDir(t *testing.T) string {
	t.Helper()
	dir, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	return dir
}

func writeTaskContextFixture(t *testing.T, root string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Join(root, "research"), 0o755); err != nil {
		t.Fatal(err)
	}
	files := map[string]string{
		"plan.md": "plan quartz", "notes.md": "notes quartz", "outcome.md": "outcome quartz",
		"task.md": "metadata quartz", filepath.Join("research", "detail.md"): "research quartz",
	}
	for path, body := range files {
		if err := os.WriteFile(filepath.Join(root, path), []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
}

func workspaceWithContext(t *testing.T, contextRoot string) string {
	t.Helper()
	worktree := t.TempDir()
	if err := os.Symlink(contextRoot, filepath.Join(worktree, config.ContextDirName())); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(contextRoot, "MEMORY.md"), []byte("existing memory"), 0o644); err != nil {
		t.Fatal(err)
	}
	return worktree
}

func assertIndexed(t *testing.T, db *DB, path string, want bool) {
	t.Helper()
	_, found, err := db.GetByPath(path)
	if err != nil {
		t.Fatal(err)
	}
	if found != want {
		t.Fatalf("indexed %q = %t, want %t", path, found, want)
	}
}
