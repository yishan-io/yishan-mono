package store

import (
	"context"
	"errors"
	"testing"
	"yishan/apps/cli/internal/platform/sqlite"
	"yishan/apps/cli/internal/workspace"
)

func TestWorkspaces_CreateListUpdateAndDelete(t *testing.T) {
	ctx := context.Background()
	workspaceStore := openTestWorkspaces(t)
	record := workspace.Record{
		ProjectID: "project-1",
		NodeID:    "node-1",
		Kind:      "worktree",
		Status:    "active",
		Branch:    stringPointer("feature/local-db"),
		LocalPath: "/tmp/yishan-local-db",
	}

	if err := workspaceStore.Create(ctx, &record); err != nil {
		t.Fatalf("create workspace: %v", err)
	}
	if record.ID == "" {
		t.Fatal("expected create to assign an id")
	}

	workspaces, err := workspaceStore.ListByProject(ctx, "project-1")
	if err != nil {
		t.Fatalf("list project workspaces: %v", err)
	}
	if len(workspaces) != 1 || workspaces[0].LocalPath != record.LocalPath {
		t.Fatalf("expected created workspace, got %#v", workspaces)
	}

	closedStatus := workspace.StatusClosed
	if err := workspaceStore.Update(ctx, record.ID, workspace.RecordUpdate{Status: &closedStatus}); err != nil {
		t.Fatalf("update workspace: %v", err)
	}
	updatedWorkspace, err := workspaceStore.Get(ctx, record.ID)
	if err != nil {
		t.Fatalf("get workspace: %v", err)
	}
	if updatedWorkspace.Status != closedStatus {
		t.Fatalf("expected closed workspace, got %#v", updatedWorkspace)
	}

	if err := workspaceStore.Delete(ctx, record.ID); err != nil {
		t.Fatalf("delete workspace: %v", err)
	}
	_, err = workspaceStore.Get(ctx, record.ID)
	if !errors.Is(err, workspace.ErrNotFound) {
		t.Fatalf("expected not found after delete, got %v", err)
	}
}

func TestWorkspaces_Create_RejectsDuplicateActiveWorkspace(t *testing.T) {
	ctx := context.Background()
	workspaceStore := openTestWorkspaces(t)
	branch := stringPointer("feature/local-db")
	firstWorkspace := workspace.Record{
		ProjectID: "project-1", NodeID: "node-1",
		Kind: "worktree", Status: "active", Branch: branch, LocalPath: "/tmp/one",
	}
	secondWorkspace := firstWorkspace
	secondWorkspace.LocalPath = "/tmp/two"

	if err := workspaceStore.Create(ctx, &firstWorkspace); err != nil {
		t.Fatalf("create first workspace: %v", err)
	}
	if err := workspaceStore.Create(ctx, &secondWorkspace); err == nil {
		t.Fatal("expected duplicate active workspace to be rejected")
	}
}

func openTestWorkspaces(t *testing.T) *Workspaces {
	t.Helper()
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	if err := sqlite.Migrate(database); err != nil {
		t.Fatalf("migrate database: %v", err)
	}
	return NewWorkspaces(database)
}

func TestStore_ListPreservesOptionalAndEmptyFields(t *testing.T) {
	raw := openTestWorkspaces(t)
	ctx := context.Background()

	branch := "feature/x"
	if err := raw.Create(ctx, &workspace.Record{
		ID: "ws-1", ProjectID: "project-1", NodeID: "node-1",
		Kind: "worktree", Status: "active", Branch: &branch, LocalPath: "/tmp/ws-1",
	}); err != nil {
		t.Fatalf("create ws-1: %v", err)
	}
	if err := raw.Create(ctx, &workspace.Record{
		ID: "ws-2", Kind: "folder", Status: "closed", LocalPath: "/tmp/ws-2",
	}); err != nil {
		t.Fatalf("create ws-2: %v", err)
	}

	rows, err := raw.List(ctx)
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	if len(rows) != 2 {
		t.Fatalf("rows = %d, want 2", len(rows))
	}

	first := rows[0]
	if first.Branch == nil || *first.Branch != "feature/x" {
		t.Fatalf("row.Branch = %v, want feature/x", first.Branch)
	}
	if first.Kind != "worktree" || first.Status != "active" {
		t.Fatalf("row = %#v", first)
	}

	second := rows[1]
	if second.Branch != nil {
		t.Fatalf("empty optional fields must stay nil, got %#v", second)
	}
	if second.Kind != "folder" || second.Status != "closed" {
		t.Fatalf("row2 = %#v", second)
	}
}

func TestStore_UpdateReturnsNotFoundSentinel(t *testing.T) {
	store := openTestWorkspaces(t)
	status := workspace.StatusClosed
	err := store.Update(context.Background(), "missing", workspace.RecordUpdate{Status: &status})
	if !errors.Is(err, workspace.ErrNotFound) {
		t.Fatalf("err = %v, want workspace.ErrNotFound", err)
	}
}
