package service

import (
	"context"
	"testing"
	workspacestore "yishan/apps/cli/internal/workspace/store"

	"yishan/apps/cli/internal/workspace"
)

func TestRetryClose_PersistedWorkspaceWithoutHydratedRuntime(t *testing.T) {
	database := openMigratedTestDB(t)
	svc := newBehaviorHandler(t, nil, "node-1", database)
	store := workspacestore.NewWorkspaceStore(database)
	workspaceID := "persisted-only"
	path := t.TempDir()
	if err := store.Create(context.Background(), &workspace.Record{
		ID: workspaceID, Kind: workspace.KindWorktree, Status: "active",
		LocalPath: path, State: workspace.StateActive,
	}); err != nil {
		t.Fatalf("create persisted workspace: %v", err)
	}

	// Startup retries can run before this persisted workspace is hydrated.
	svc.deps.Registry = nil
	if err := svc.RetryClose(context.Background(), workspacestore.PendingWorkspaceCleanup{
		WorkspaceID: workspaceID,
		Path:        path,
	}); err != nil {
		t.Fatalf("retry persisted cleanup without runtime: %v", err)
	}

	persisted, err := store.Get(context.Background(), workspaceID)
	if err != nil {
		t.Fatalf("get closed workspace: %v", err)
	}
	if persisted.Status != workspace.StatusClosed {
		t.Fatalf("persisted status = %q, want %q", persisted.Status, workspace.StatusClosed)
	}
}
