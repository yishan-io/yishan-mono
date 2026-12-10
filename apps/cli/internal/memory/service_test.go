package memory

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"yishan/apps/cli/internal/memory/index"
	"yishan/apps/cli/internal/platform/config"
)

// ── shouldIndexPath ───────────────────────────────────────────────────────────

// TestShouldIndexPath documents the invariant: shouldIndexPath only accepts
// canonical (symlink-resolved) paths. Worktree paths that contain a .my-context
// symlink are NOT matched — the resolution burden sits with the caller
// (forwardMemoryFileChanges in jsonrpc_handler.go).
func TestShouldIndexPath(t *testing.T) {
	t.Setenv(config.HomeEnvKey, "")
	cases := []struct {
		path string
		want bool
	}{
		// Canonical contexts path → accepted.
		{"/Users/user/.yishan/contexts/my-repo/MEMORY.md", true},
		{"/Users/user/.yishan/contexts/my-repo/tasks/t01/notes.md", true},
		// Nested .my-context duplicate under a context root → rejected.
		{"/Users/user/.yishan/contexts/my-repo/.my-context/MEMORY.md", false},
		{"/Users/user/.yishan/contexts/my-repo/.my-context/.my-context/MEMORY.md", false},
		// The retired global memory directory is not indexed.
		{"/Users/user/.yishan/memory/global/MEMORY.md", false},
		// Unresolved worktree symlink path → rejected (caller must resolve first).
		{"/Users/user/.yishan/worktrees/my-repo/ws/.my-context/MEMORY.md", false},
		// Canonical context root nested duplicate → still rejected (regression).
		{"/Users/user/.yishan/contexts/my-repo/.my-context/architecture/notes.md", false},
		// Project-root real .my-context (non-git project) → accepted.
		{"/Users/user/code/plain-project/.my-context/MEMORY.md", true},
		{"/Users/user/code/plain-project/.my-context/architecture/notes.md", true},
		// Nested .my-context inside a project-root real dir → rejected.
		{"/Users/user/code/plain-project/.my-context/.my-context/MEMORY.md", false},
		// Non-markdown file → rejected.
		{"/Users/user/.yishan/contexts/my-repo/state.json", false},
		// Unrelated path → rejected.
		{"/Users/user/code/project/README.md", false},
	}
	for _, tc := range cases {
		got := shouldIndexPath(tc.path)
		if got != tc.want {
			t.Errorf("shouldIndexPath(%q) = %v; want %v", tc.path, got, tc.want)
		}
	}
}

func TestShouldIndexPathFollowsYishanHome(t *testing.T) {
	t.Setenv(config.HomeEnvKey, "/Users/user/.yishan-dev")
	if !shouldIndexPath("/Users/user/.yishan-dev/contexts/my-repo/MEMORY.md") {
		t.Error("a context file of the Yishan home is not indexed")
	}
	if shouldIndexPath("/Users/user/.yishan-dev/worktrees/my-repo/ws/.my-context/MEMORY.md") {
		t.Error("an unresolved worktree path of the Yishan home is indexed")
	}
}

func TestService_WatcherIncrementalFilteringUsesManagedTaskRoots(t *testing.T) {
	db := openTestDB(t)
	worktree := t.TempDir()
	contextRoot := filepath.Join(worktree, config.ContextDirName())
	taskRoot := filepath.Join(contextRoot, "task-context", "task-1")
	nestedPath := filepath.Join(contextRoot, "architecture", "task-context", "design.md")
	managedPlan := filepath.Join(taskRoot, "plan.md")
	managedMetadata := filepath.Join(taskRoot, "task.md")
	for path, body := range map[string]string{
		nestedPath:      "nested watcher design",
		managedPlan:     "managed plan",
		managedMetadata: "metadata",
	} {
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	service := &Service{db: db, now: time.Now, taskContexts: make(map[string]index.TaskContextRef)}
	service.registerTaskContexts(
		[]index.TaskContextRef{{Directory: taskRoot, TaskID: "task-1", ProjectID: "project-1"}},
	)
	if !service.ShouldIndex(nestedPath) || !service.ShouldIndex(managedPlan) || service.ShouldIndex(managedMetadata) {
		t.Fatal("watcher filtering did not distinguish nested directories from the managed root")
	}
	if err := service.OnFileChanged(nestedPath, worktree, "project-1"); err != nil {
		t.Fatal(err)
	}
	if err := service.OnFileChanged(managedPlan, worktree, "project-1"); err != nil {
		t.Fatal(err)
	}
	assertIndexed(t, db, nestedPath, true)
	canonicalPlan, err := filepath.EvalSymlinks(managedPlan)
	if err != nil {
		t.Fatal(err)
	}
	assertIndexed(t, db, canonicalPlan, true)
	assertIndexed(t, db, managedMetadata, false)
}

func TestService_IncrementalWatcherSkipsOrphanTopLevelTaskContext(t *testing.T) {
	db := openTestDB(t)
	worktree := t.TempDir()
	contextRoot := filepath.Join(worktree, config.ContextDirName())
	orphanRoot := filepath.Join(contextRoot, "task-context", "orphan-task")
	nestedPath := filepath.Join(contextRoot, "architecture", "task-context", "design.md")
	paths := []string{
		filepath.Join(orphanRoot, "plan.md"),
		filepath.Join(orphanRoot, "task.md"),
		filepath.Join(orphanRoot, "research", "detail.md"),
	}
	for _, path := range append(paths, nestedPath) {
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte("incremental orphan phrase"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	service := &Service{db: db, now: time.Now, taskContexts: make(map[string]index.TaskContextRef)}
	for _, path := range append(paths, nestedPath) {
		if err := service.OnFileChanged(path, worktree, "project-1"); err != nil {
			t.Fatal(err)
		}
	}
	for _, path := range paths {
		assertIndexed(t, db, path, false)
	}
	assertIndexed(t, db, nestedPath, true)
}

func TestService_OnFileDeletedRemovesManagedTaskContextThroughSymlink(t *testing.T) {
	db := openTestDB(t)
	canonicalRoot := t.TempDir()
	taskRoot := filepath.Join(canonicalRoot, "task-context", "task-delete")
	if err := os.MkdirAll(taskRoot, 0o755); err != nil {
		t.Fatal(err)
	}
	canonicalPlan := filepath.Join(taskRoot, "plan.md")
	if err := os.WriteFile(canonicalPlan, []byte("delete attributed plan"), 0o644); err != nil {
		t.Fatal(err)
	}
	worktree := t.TempDir()
	if err := os.Symlink(canonicalRoot, filepath.Join(worktree, config.ContextDirName())); err != nil {
		t.Fatal(err)
	}
	symlinkPlan := filepath.Join(worktree, config.ContextDirName(), "task-context", "task-delete", "plan.md")
	service := &Service{db: db, now: time.Now, taskContexts: make(map[string]index.TaskContextRef)}
	service.registerTaskContexts(
		[]index.TaskContextRef{{Directory: taskRoot, TaskID: "task-delete", ProjectID: "project-1"}},
	)
	if err := service.OnFileChanged(symlinkPlan, worktree, "project-1"); err != nil {
		t.Fatal(err)
	}
	indexedPlan, err := filepath.EvalSymlinks(canonicalPlan)
	if err != nil {
		t.Fatal(err)
	}
	assertIndexed(t, db, indexedPlan, true)
	if err := os.Remove(symlinkPlan); err != nil {
		t.Fatal(err)
	}
	if err := service.OnFileDeleted(symlinkPlan); err != nil {
		t.Fatal(err)
	}
	assertIndexed(t, db, indexedPlan, false)
}

func openTestDB(t *testing.T) *index.DB {
	t.Helper()
	db, err := index.Open(filepath.Join(t.TempDir(), "memory.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = db.Close() })
	return db
}

func assertIndexed(t *testing.T, db *index.DB, path string, want bool) {
	t.Helper()
	_, found, err := db.GetByPath(path)
	if err != nil || found != want {
		t.Fatalf("index contains %s = %t, error = %v; want %t", path, found, err, want)
	}
}

func TestService_ReconcileAndIncrementalIndexAgreeOnSymlinkedTaskContextPath(t *testing.T) {
	db := openTestDB(t)
	realData := t.TempDir()
	linkedData := filepath.Join(t.TempDir(), "data")
	if err := os.Symlink(realData, linkedData); err != nil {
		t.Fatal(err)
	}
	taskRoot := filepath.Join(linkedData, "tasks", "2026-12", "task-1")
	if err := os.MkdirAll(taskRoot, 0o755); err != nil {
		t.Fatal(err)
	}
	linkedPlan := filepath.Join(taskRoot, "plan.md")
	if err := os.WriteFile(linkedPlan, []byte("symlinked plan phrase"), 0o644); err != nil {
		t.Fatal(err)
	}
	service := &Service{db: db, now: time.Now, taskContexts: make(map[string]index.TaskContextRef)}
	refs := []index.TaskContextRef{{Directory: taskRoot, TaskID: "task-1", ProjectID: "project-1"}}

	if _, err := service.Reconcile(nil, refs); err != nil {
		t.Fatal(err)
	}
	if err := service.OnFileChanged(linkedPlan, "", ""); err != nil {
		t.Fatal(err)
	}

	paths, err := db.AllPaths()
	if err != nil {
		t.Fatal(err)
	}
	canonicalPlan, err := filepath.EvalSymlinks(linkedPlan)
	if err != nil {
		t.Fatal(err)
	}
	if len(paths) != 1 || paths[0] != canonicalPlan {
		t.Fatalf("indexed paths = %v, want only %s", paths, canonicalPlan)
	}
}
