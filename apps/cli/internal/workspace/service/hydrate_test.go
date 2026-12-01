package service

import (
	"context"
	"os"
	"path/filepath"
	"testing"
	"yishan/apps/cli/internal/files/watch"
	"yishan/apps/cli/internal/git"
	"yishan/apps/cli/internal/platform/sqlite"
	"yishan/apps/cli/internal/terminal"
	"yishan/apps/cli/internal/workspace"
	"yishan/apps/cli/internal/workspace/instance"
	workspacestore "yishan/apps/cli/internal/workspace/store"
)

func TestHydrate_RestoresActiveWorkspace(t *testing.T) {
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	if err := sqlite.Migrate(database); err != nil {
		t.Fatalf("migrate database: %v", err)
	}
	workspacePath := t.TempDir()
	workspaceStore := workspacestore.NewWorkspaces(database)
	if err := workspaceStore.Create(context.Background(), &workspace.Record{
		ID: "workspace-1", OrganizationID: "org-1", ProjectID: "project-1", NodeID: "node-1",
		Kind: "worktree", Status: "active", LocalPath: workspacePath,
	}); err != nil {
		t.Fatalf("create workspace: %v", err)
	}
	pullRequests := workspacestore.NewPullRequests(database)
	pr := &workspace.PullRequest{Number: 42, Status: "open", UpdatedAt: "2026-07-29T00:00:00Z"}
	if err := pullRequests.UpsertPR(context.Background(), "workspace-1", "org-1", pr); err != nil {
		t.Fatalf("create pull request: %v", err)
	}

	svc := New(Deps{
		WorkspaceStore: workspaceStore, PullRequestStore: pullRequests,
		Registry: instance.NewRegistry(),
	})
	if err := svc.Hydrate(context.Background()); err != nil {
		t.Fatalf("hydrate manager: %v", err)
	}
	workspace, ok := svc.deps.Registry.Get("workspace-1")
	if !ok {
		t.Fatalf("get hydrated workspace: not found")
	}
	canonicalWorkspacePath, err := filepath.EvalSymlinks(workspacePath)
	if err != nil {
		t.Fatalf("canonicalize workspace path: %v", err)
	}
	if workspace.Path != canonicalWorkspacePath || workspace.ProjectID != "project-1" {
		t.Fatalf("unexpected hydrated workspace: %#v", workspace)
	}
	if workspace.PullRequest == nil || workspace.PullRequest.Number != 42 {
		t.Fatalf("expected hydrated pull request, got %#v", workspace.PullRequest)
	}
}

func TestOpen_CanonicalizesSymlinkedWorkspacePath(t *testing.T) {
	realWorkspacePath, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatalf("eval symlinks: %v", err)
	}
	root := t.TempDir()
	symlinkPath := filepath.Join(root, "workspace-link")
	if err := os.Symlink(realWorkspacePath, symlinkPath); err != nil {
		t.Skipf("symlink unavailable: %v", err)
	}

	svc := New(Deps{Registry: instance.NewRegistry(), Terminals: terminal.NewManager()})
	openedWorkspace, err := svc.Open(workspace.OpenRequest{ID: "ws-1", Path: symlinkPath})
	if err != nil {
		t.Fatalf("open workspace: %v", err)
	}
	if openedWorkspace.Path != realWorkspacePath {
		t.Fatalf("expected canonical workspace path %q, got %q", realWorkspacePath, openedWorkspace.Path)
	}

	// The instance registry resolves the canonical path: a symlink path must
	// resolve to the same instance as the real path.
	resolvedHandle, ok := svc.deps.Registry.GetByPath(symlinkPath)
	if !ok {
		t.Fatalf("workspace handle by symlink path not found")
	}
	if resolvedHandle.Path != realWorkspacePath {
		t.Fatalf("expected handle to resolve canonical path %q, got %q", realWorkspacePath, resolvedHandle.Path)
	}
}

func TestOpen_ReplacesExistingWorkspaceForSamePath(t *testing.T) {
	root := t.TempDir()
	svc := New(Deps{Registry: instance.NewRegistry(), Terminals: terminal.NewManager()})

	if _, err := svc.Open(workspace.OpenRequest{ID: "stale-id", Path: root}); err != nil {
		t.Fatalf("open stale workspace: %v", err)
	}

	openedWorkspace, err := svc.Open(workspace.OpenRequest{
		ID:        "workspace-1",
		Path:      root,
		OrgID:     "org-1",
		ProjectID: "project-1",
	})
	if err != nil {
		t.Fatalf("re-open workspace with authoritative metadata: %v", err)
	}
	if openedWorkspace.ID != "workspace-1" {
		t.Fatalf("expected authoritative workspace id to be kept, got %q", openedWorkspace.ID)
	}
	if openedWorkspace.OrgID != "org-1" {
		t.Fatalf("expected org id to be updated, got %q", openedWorkspace.OrgID)
	}
	if openedWorkspace.ProjectID != "project-1" {
		t.Fatalf("expected project id to be updated, got %q", openedWorkspace.ProjectID)
	}

	if _, ok := svc.deps.Registry.Get("stale-id"); ok {
		t.Fatal("expected stale workspace id to be removed after path re-open")
	}

	workspaces := svc.deps.Registry.List()
	if len(workspaces) != 1 {
		t.Fatalf("expected exactly one workspace after re-open, got %d", len(workspaces))
	}
	if workspaces[0].ID != "workspace-1" {
		t.Fatalf("expected only authoritative workspace to remain, got %q", workspaces[0].ID)
	}
}

func TestHydrate_MissingWorktreeMarkedError(t *testing.T) {
	svc, store := openTestManagerStore(t)
	missingPath := filepath.Join(t.TempDir(), "deleted-worktree")
	branchMissing := "feature/missing"
	if err := store.Create(context.Background(), &workspace.Record{
		ID: "workspace-1", OrganizationID: "org-1", ProjectID: "project-1", NodeID: "node-1",
		Kind: "worktree", Status: "active", Branch: &branchMissing, LocalPath: missingPath,
	}); err != nil {
		t.Fatalf("create workspace: %v", err)
	}
	healthyPath := t.TempDir()
	branchHealthy := "feature/healthy"
	if err := store.Create(context.Background(), &workspace.Record{
		ID: "workspace-2", OrganizationID: "org-1", ProjectID: "project-1", NodeID: "node-1",
		Kind: "worktree", Status: "active", Branch: &branchHealthy, LocalPath: healthyPath,
	}); err != nil {
		t.Fatalf("create workspace: %v", err)
	}

	if err := svc.Hydrate(context.Background()); err != nil {
		t.Fatalf("hydrate manager: %v", err)
	}

	healthy, ok := svc.deps.Registry.Get("workspace-2")
	if !ok {
		t.Fatalf("expected healthy workspace restored: not found")
	}
	if healthy.State != workspace.StateActive {
		t.Fatalf("expected healthy workspace active, got %q", healthy.State)
	}

	broken, ok := svc.deps.Registry.Get("workspace-1")
	if !ok {
		t.Fatalf("expected missing-path workspace registered as error: not found")
	}
	if broken.State != workspace.StateError || broken.Health != workspace.HealthPathMissing {
		t.Fatalf("expected error/path-missing, got state=%q health=%q", broken.State, broken.Health)
	}

	persisted, err := store.Get(context.Background(), "workspace-1")
	if err != nil {
		t.Fatalf("get persisted workspace: %v", err)
	}
	if persisted.Status != "active" {
		t.Fatalf("expected persisted status to stay active, got %q", persisted.Status)
	}
}

func TestHydrate_NonMissingOpenFailureMarkedError(t *testing.T) {
	svc, store := openTestManagerStore(t)
	filePath := filepath.Join(t.TempDir(), "not-a-directory")
	if err := os.WriteFile(filePath, []byte("x"), 0o600); err != nil {
		t.Fatalf("write file: %v", err)
	}
	branch := "feature/file"
	if err := store.Create(context.Background(), &workspace.Record{
		ID: "workspace-1", OrganizationID: "org-1", ProjectID: "project-1", NodeID: "node-1",
		Kind: "worktree", Status: "active", Branch: &branch, LocalPath: filePath,
	}); err != nil {
		t.Fatalf("create workspace: %v", err)
	}

	if err := svc.Hydrate(context.Background()); err != nil {
		t.Fatalf("hydrate manager: %v", err)
	}
	ws, ok := svc.deps.Registry.Get("workspace-1")
	if !ok {
		t.Fatalf("expected workspace registered as error: not found")
	}
	if ws.State != workspace.StateError || ws.Health != workspace.HealthPathMissing {
		t.Fatalf("expected error/path-missing, got state=%q health=%q", ws.State, ws.Health)
	}
}

func TestHydrate_SkipsClosedWorkspaces(t *testing.T) {
	svc, store := openTestManagerStore(t)
	missingPath := filepath.Join(t.TempDir(), "deleted-worktree")
	branch := "feature/closed"
	if err := store.Create(context.Background(), &workspace.Record{
		ID: "workspace-1", OrganizationID: "org-1", ProjectID: "project-1", NodeID: "node-1",
		Kind: "worktree", Status: "closed", Branch: &branch, LocalPath: missingPath,
	}); err != nil {
		t.Fatalf("create workspace: %v", err)
	}

	if err := svc.Hydrate(context.Background()); err != nil {
		t.Fatalf("hydrate manager: %v", err)
	}
	if _, ok := svc.deps.Registry.Get("workspace-1"); ok {
		t.Fatal("expected closed workspace to be skipped, not registered")
	}
}

func TestHydrate_OpensFolderWorkspaces(t *testing.T) {
	svc, store := openTestManagerStore(t)
	folderPath := t.TempDir()
	folder, err := store.CreateFolder(context.Background(), workspacestore.FolderInput{
		LocalPath: folderPath, NodeID: "node-1",
	})
	if err != nil {
		t.Fatalf("create folder workspace: %v", err)
	}

	if err := svc.Hydrate(context.Background()); err != nil {
		t.Fatalf("hydrate manager: %v", err)
	}
	// Folders are opened at boot like every other live workspace, so file
	// and terminal requests work after a daemon restart without the desktop
	// reopening them.
	opened, ok := svc.deps.Registry.Get(folder.ID)
	if !ok {
		t.Fatal("expected the folder workspace to be opened")
	}
	if opened.Kind != workspace.KindFolder || opened.State != workspace.StateActive {
		t.Fatalf("opened folder = kind %q state %q, want folder/active", opened.Kind, opened.State)
	}
}

func TestHydrate_RestoresPlainDirectoryAsActive(t *testing.T) {
	svc, store := openTestManagerStore(t)
	// Plain directory without .git: Open succeeds and hydrate never infers
	// not-worktree on its own (that check only runs on demand via workspace.health).
	workspacePath := t.TempDir()
	branch := "feature/plain-dir"
	if err := store.Create(context.Background(), &workspace.Record{
		ID: "workspace-1", OrganizationID: "org-1", ProjectID: "project-1", NodeID: "node-1",
		Kind: "worktree", Status: "active", Branch: &branch, LocalPath: workspacePath,
	}); err != nil {
		t.Fatalf("create workspace: %v", err)
	}

	if err := svc.Hydrate(context.Background()); err != nil {
		t.Fatalf("hydrate manager: %v", err)
	}
	ws, ok := svc.deps.Registry.Get("workspace-1")
	if !ok {
		t.Fatalf("get hydrated workspace: not found")
	}
	if ws.State != workspace.StateActive || ws.Health != workspace.HealthOK {
		t.Fatalf("expected active, got state=%q health=%q", ws.State, ws.Health)
	}
}

func TestHydrate_SkipsClosingStatusRow(t *testing.T) {
	database := openMigratedTestDB(t)
	store := workspacestore.NewWorkspaces(database)
	path := t.TempDir() // exists: proves the row is not opened
	if err := store.Create(context.Background(), &workspace.Record{
		ID: "ws-closing", OrganizationID: "org-1", ProjectID: "project-1", NodeID: "node-1",
		Kind: workspace.KindWorktree, Status: "closing", LocalPath: path,
		State: workspace.StateClosing,
	}); err != nil {
		t.Fatalf("create persisted workspace: %v", err)
	}

	svc := New(Deps{WorkspaceStore: store, Registry: instance.NewRegistry()})
	if err := svc.Hydrate(context.Background()); err != nil {
		t.Fatalf("HydrateFromDB: %v", err)
	}
	// A closing row is a tombstone-for-listing: it must not be restored, and
	// it must not be promoted to error (which would resurrect it as closable).
	if len(svc.deps.Registry.List()) != 0 {
		t.Fatalf("expected closing row skipped, got %v", svc.deps.Registry.List())
	}
}

func TestHydrate_ResetsErrorHealthOnRecoveredRow(t *testing.T) {
	database := openMigratedTestDB(t)
	store := workspacestore.NewWorkspaces(database)
	path := t.TempDir() // exists, so the row can be opened
	if err := store.Create(context.Background(), &workspace.Record{
		ID: "ws-recovered", OrganizationID: "org-1", ProjectID: "project-1", NodeID: "node-1",
		Kind: workspace.KindWorktree, Status: "active", LocalPath: path,
	}); err != nil {
		t.Fatalf("create persisted workspace: %v", err)
	}

	svc := New(Deps{WorkspaceStore: store, Registry: instance.NewRegistry()})
	if err := svc.Hydrate(context.Background()); err != nil {
		t.Fatalf("HydrateFromDB: %v", err)
	}

	ws, ok := svc.deps.Registry.Get("ws-recovered")
	if !ok {
		t.Fatalf("get hydrated workspace: not found")
	}
	if ws.State != workspace.StateActive || ws.Health != "" || ws.Kind != workspace.KindWorktree {
		t.Fatalf("hydrated workspace = %#v, want state active health empty", ws)
	}
}

// TestWatchActive_WatchesHydratedWorkspaces checks that hydration alone does
// not register watchers and that WatchActive, the next startup step, does.
func TestWatchActive_WatchesHydratedWorkspaces(t *testing.T) {
	root := t.TempDir()
	if err := os.MkdirAll(filepath.Join(root, ".git"), 0o755); err != nil {
		t.Fatal(err)
	}
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	if err := sqlite.Migrate(database); err != nil {
		t.Fatalf("migrate database: %v", err)
	}
	workspaceStore := workspacestore.NewWorkspaces(database)
	if err := workspaceStore.Create(context.Background(), &workspace.Record{
		ID: "workspace-1", OrganizationID: "org-1", ProjectID: "project-1", NodeID: "node-1",
		Kind: "worktree", Status: "active", LocalPath: root, State: "active",
	}); err != nil {
		t.Fatalf("create workspace: %v", err)
	}
	watchers := watch.New(watch.Config{Git: git.NewClient(), LinkName: workspace.ContextLinkName})
	t.Cleanup(watchers.Close)
	svc := New(Deps{WorkspaceStore: workspaceStore, Registry: instance.NewRegistry(), Watchers: watchers})

	if err := svc.Hydrate(context.Background()); err != nil {
		t.Fatalf("hydrate workspaces: %v", err)
	}
	hydrated, ok := svc.deps.Registry.Get("workspace-1")
	if !ok {
		t.Fatal("hydrated workspace not found")
	}
	if watchers.IsWatching(hydrated.Path) {
		t.Fatal("hydration alone registered a watcher")
	}
	svc.WatchActive()
	if !watchers.IsWatching(hydrated.Path) {
		t.Fatalf("expected a watcher for hydrated workspace path %q", hydrated.Path)
	}
}
