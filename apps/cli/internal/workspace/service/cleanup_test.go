package service

import (
	"context"
	"os"
	"path/filepath"
	"testing"
	"yishan/apps/cli/internal/workspace"
	workspacestore "yishan/apps/cli/internal/workspace/store"
)

func TestRetryPendingWorkspaceCleanups_MarksWorkspaceClosed(t *testing.T) {
	database := openMigratedTestDB(t)
	cleanupStore := workspacestore.NewCleanups(database)
	workspacePath := t.TempDir()
	workspaceStore := workspacestore.NewWorkspaces(database)
	if err := workspaceStore.Create(context.Background(), &workspace.Record{
		ID: "workspace-1", OrganizationID: "org-1", ProjectID: "project-1", NodeID: "node-1",
		Kind: "worktree", Status: "closing", LocalPath: workspacePath,
	}); err != nil {
		t.Fatalf("create workspace: %v", err)
	}
	if err := cleanupStore.Add(
		workspacestore.PendingCleanup{WorkspaceID: "workspace-1", Path: workspacePath},
	); err != nil {
		t.Fatalf("add pending cleanup: %v", err)
	}

	workspaceSvc := New(Deps{
		CleanupStore:   cleanupStore,
		WorkspaceStore: workspacestore.NewWorkspaces(database),
		ServerCtx:      context.Background(),
	})
	workspaceSvc.retryPendingCleanups(context.Background())

	items, err := cleanupStore.List()
	if err != nil {
		t.Fatalf("list pending cleanups: %v", err)
	}
	if len(items) != 0 {
		t.Fatalf("expected no pending cleanups after retry, got %d", len(items))
	}
	persisted, err := workspaceStore.Get(context.Background(), "workspace-1")
	if err != nil {
		t.Fatalf("get persisted workspace: %v", err)
	}
	if persisted.Status != "closed" {
		t.Fatalf("expected workspace status closed, got %q", persisted.Status)
	}
}

func TestRetryPendingWorkspaceCleanups_BeginFailurePreservesPendingCleanup(t *testing.T) {
	database := openMigratedTestDB(t)
	cleanupStore := workspacestore.NewCleanups(database)
	workspacePath := t.TempDir()
	workspaceStore := workspacestore.NewWorkspaces(database)
	if err := workspaceStore.Create(context.Background(), &workspace.Record{
		ID: "workspace-1", OrganizationID: "org-1", ProjectID: "project-1", NodeID: "node-1",
		Kind: "worktree", Status: "closing", LocalPath: workspacePath,
	}); err != nil {
		t.Fatalf("create workspace: %v", err)
	}
	if err := cleanupStore.Add(
		workspacestore.PendingCleanup{WorkspaceID: "workspace-1", Path: workspacePath},
	); err != nil {
		t.Fatalf("add pending cleanup: %v", err)
	}
	workspaceSvc := New(
		Deps{
			CleanupStore:   cleanupStore,
			WorkspaceStore: workspacestore.NewWorkspaces(database),
			ServerCtx:      context.Background(),
		},
	)
	workspaceSvc.SetAgentCleanupLifecycle(func(context.Context, string) (AgentCleanup, error) {
		return testAgentCleanup{
			abort:  func() {},
			commit: func() { t.Fatal("must not commit failed retry") },
		}, context.DeadlineExceeded
	})
	workspaceSvc.retryPendingCleanups(context.Background())

	items, err := cleanupStore.List()
	if err != nil {
		t.Fatalf("list pending cleanups: %v", err)
	}
	if len(items) != 1 {
		t.Fatalf("pending cleanups = %d, want 1", len(items))
	}
	persisted, err := workspaceStore.Get(context.Background(), "workspace-1")
	if err != nil {
		t.Fatalf("get persisted workspace: %v", err)
	}
	if persisted.Status != "closing" {
		t.Fatalf("workspace status = %q, want closing", persisted.Status)
	}
}

func TestRetryPendingWorkspaceCleanups_StopsAgentsBeforeRemovingPath(t *testing.T) {
	database := openMigratedTestDB(t)
	cleanupStore := workspacestore.NewCleanups(database)
	workspacePath := createRetryWorktree(t)
	if err := cleanupStore.Add(
		workspacestore.PendingCleanup{WorkspaceID: "workspace-1", Path: workspacePath},
	); err != nil {
		t.Fatalf("add pending cleanup: %v", err)
	}
	workspaceSvc := New(
		Deps{
			CleanupStore:   cleanupStore,
			WorkspaceStore: workspacestore.NewWorkspaces(database),
			ServerCtx:      context.Background(),
		},
	)
	wasPresentWhenStopped := false
	workspaceSvc.SetAgentCleanupLifecycle(func(context.Context, string) (AgentCleanup, error) {
		_, statErr := os.Stat(workspacePath)
		wasPresentWhenStopped = statErr == nil
		return testAgentCleanup{
			abort:  func() { t.Fatal("successful retry must not abort agent cleanup") },
			commit: func() {},
		}, nil
	})
	workspaceSvc.retryPendingCleanups(context.Background())

	if !wasPresentWhenStopped {
		t.Fatal("agent cleanup did not run before worktree removal")
	}
	if _, err := os.Stat(workspacePath); !os.IsNotExist(err) {
		t.Fatalf("workspace path still exists after retry: %v", err)
	}
}

func TestRetryPendingWorkspaceCleanups_FailureRetainsPathAndPendingEntry(t *testing.T) {
	database := openMigratedTestDB(t)
	cleanupStore := workspacestore.NewCleanups(database)
	workspacePath := t.TempDir()
	if err := cleanupStore.Add(
		workspacestore.PendingCleanup{WorkspaceID: "workspace-1", Path: workspacePath},
	); err != nil {
		t.Fatalf("add pending cleanup: %v", err)
	}
	workspaceSvc := New(
		Deps{
			CleanupStore:   cleanupStore,
			WorkspaceStore: workspacestore.NewWorkspaces(database),
			ServerCtx:      context.Background(),
		},
	)
	workspaceSvc.SetAgentCleanupLifecycle(func(context.Context, string) (AgentCleanup, error) {
		return testAgentCleanup{
			abort:  func() {},
			commit: func() { t.Fatal("failed retry must not commit agent cleanup") },
		}, context.DeadlineExceeded
	})
	workspaceSvc.retryPendingCleanups(context.Background())

	if _, err := os.Stat(workspacePath); err != nil {
		t.Fatalf("failed retry removed workspace path: %v", err)
	}
	items, err := cleanupStore.List()
	if err != nil {
		t.Fatalf("list pending cleanups: %v", err)
	}
	if len(items) != 1 || items[0].Path != workspacePath {
		t.Fatalf("pending cleanups = %#v, want retained path %q", items, workspacePath)
	}
}

func createRetryWorktree(t *testing.T) string {
	t.Helper()
	repo := t.TempDir()
	initTestGitRepoWithCommit(t, repo)
	path := filepath.Join(t.TempDir(), "workspace")
	runGitCmd(t, repo, "worktree", "add", "-b", "retry", path)
	return path
}

func TestRetryPendingCleanups_KeepsWorkspaceAnOlderDaemonRestored(t *testing.T) {
	path := createRetryWorktree(t)
	svc, store, request := newRetryFixture(t, path)
	status := workspace.StatusActive
	if err := store.Update(
		context.Background(),
		request.WorkspaceID,
		workspace.RecordUpdate{Status: &status},
	); err != nil {
		t.Fatal(err)
	}
	svc.retryPendingCleanups(context.Background())

	if _, err := os.Stat(path); err != nil {
		t.Fatalf("cleanup removed an active workspace: %v", err)
	}
	if items, err := svc.deps.CleanupStore.List(); err != nil || len(items) != 0 {
		t.Fatalf("stale cleanup still queued: %+v, %v", items, err)
	}
}
