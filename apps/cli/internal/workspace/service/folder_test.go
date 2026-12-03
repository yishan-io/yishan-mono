package service

import (
	"context"
	"encoding/json"
	"errors"
	"testing"
	"yishan/apps/cli/internal/platform/sqlite"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
	workspacestore "yishan/apps/cli/internal/workspace/store"
)

// newFolderHandler builds a Service wired to an in-memory(disk-backed)
// migrated database so folder RPC handlers can persist rows.
func newFolderHandler(t *testing.T) (*Service, *workspacestore.Workspaces) {
	t.Helper()
	s := newTestHandler(t)
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	if err := sqlite.Migrate(database); err != nil {
		t.Fatalf("migrate database: %v", err)
	}
	s.setTestDatabase(database)
	return s, workspacestore.NewWorkspaces(database)
}

func TestWorkspaceListLocalFolders_ReturnsOnlyFolders(t *testing.T) {
	s, store := newFolderHandler(t)
	if _, err := store.CreateFolder(
		context.Background(),
		workspacestore.FolderInput{LocalPath: t.TempDir(), NodeID: "node-1"},
	); err != nil {
		t.Fatalf("create folder: %v", err)
	}
	// Add a normal worktree row that must NOT appear in the folder list.
	if err := store.Create(context.Background(), &workspace.Record{
		ID: "ws-1", OrganizationID: "org-1", ProjectID: "project-1", NodeID: "node-1",
		Kind: "worktree", Status: "active", LocalPath: t.TempDir(),
	}); err != nil {
		t.Fatalf("create worktree row: %v", err)
	}

	result, err := s.callRPCForTest(context.Background(), rpc.MethodWorkspaceListLocalFolders, json.RawMessage{})
	if err != nil {
		t.Fatalf("list local folders: %v", err)
	}
	rows, ok := result.([]workspace.Record)
	if !ok {
		t.Fatalf("unexpected result type %T", result)
	}
	if len(rows) != 1 {
		t.Fatalf("expected exactly 1 folder row, got %d", len(rows))
	}
	if rows[0].Kind != "folder" {
		t.Fatalf("expected folder kind, got %q", rows[0].Kind)
	}
}

func TestWorkspaceListLocalFolders_AppliesRuntimeState(t *testing.T) {
	s, store := newFolderHandler(t)
	folder, err := store.CreateFolder(
		context.Background(),
		workspacestore.FolderInput{LocalPath: t.TempDir(), NodeID: "node-1"},
	)
	if err != nil {
		t.Fatalf("create folder: %v", err)
	}
	s.deps.Registry.Open(workspace.Workspace{
		ID: folder.ID, Path: folder.LocalPath, Kind: workspace.KindFolder,
		State: workspace.StateError, Health: workspace.HealthPathMissing,
	})

	rows, err := s.ListLocalFolders(context.Background(), rpc.WorkspaceListLocalFoldersParams{})
	if err != nil {
		t.Fatalf("list local folders: %v", err)
	}
	if len(rows) != 1 || rows[0].State != workspace.StateError ||
		rows[0].Health == nil || *rows[0].Health != string(workspace.HealthPathMissing) {
		t.Fatalf("rows = %#v, want one error/path-missing folder", rows)
	}
}

func TestIsFolderPathUniqueViolation_DetectsRealSQLiteError(t *testing.T) {
	realErr := "create folder workspace: constraint failed: UNIQUE constraint failed: workspaces.local_path (2067)"
	if !isFolderPathUniqueViolation(errors.New(realErr)) {
		t.Fatal("expected real SQLite folder-path unique error to be detected")
	}
	if isFolderPathUniqueViolation(nil) {
		t.Fatal("expected nil to not be a unique violation")
	}
	if isFolderPathUniqueViolation(errors.New("create workspace: some other error")) {
		t.Fatal("expected unrelated error to not be a unique violation")
	}
}
