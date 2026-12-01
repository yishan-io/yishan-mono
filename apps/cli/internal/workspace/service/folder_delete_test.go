package service

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"testing"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
	workspacestore "yishan/apps/cli/internal/workspace/store"
)

func TestDeleteLocalFolder_RenamedDirectoryPreservesFiles(t *testing.T) {
	s, store := newFolderHandler(t)
	ctx := context.Background()
	folderPath := filepath.Join(t.TempDir(), "original")
	const sentinelName, sentinelContent = "sentinel.txt", "keep this file untouched\n"
	if err := os.Mkdir(folderPath, 0o755); err != nil {
		t.Fatalf("create folder: %v", err)
	}
	if err := os.WriteFile(filepath.Join(folderPath, sentinelName), []byte(sentinelContent), 0o644); err != nil {
		t.Fatalf("write sentinel: %v", err)
	}
	folderID := importAndOpenRenamedFolderForTest(t, s, folderPath)
	renamedPath := filepath.Join(filepath.Dir(folderPath), "renamed")
	if err := os.Rename(folderPath, renamedPath); err != nil {
		t.Fatalf("rename folder: %v", err)
	}
	if _, err := os.Stat(folderPath); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("original path stat error = %v, want not-exist", err)
	}
	if _, err := s.DeleteLocalFolder(ctx, rpc.WorkspaceDeleteLocalFolderParams{ID: folderID}); err != nil {
		t.Fatalf("delete renamed local folder by existing ID: %v", err)
	}
	assertRenamedFolderUnregistered(t, s, store, folderID)
	if info, err := os.Stat(renamedPath); err != nil || !info.IsDir() {
		t.Fatalf("renamed directory missing or not a directory: %v", err)
	}
	content, err := os.ReadFile(filepath.Join(renamedPath, sentinelName))
	if err != nil {
		t.Fatalf("read preserved sentinel: %v", err)
	}
	if string(content) != sentinelContent {
		t.Fatalf("sentinel content = %q, want %q", content, sentinelContent)
	}
}

func importAndOpenRenamedFolderForTest(t *testing.T, s *Service, folderPath string) string {
	t.Helper()
	imported, err := s.ImportLocalPath(context.Background(), rpc.WorkspaceImportLocalPathParams{Path: folderPath})
	if err != nil {
		t.Fatalf("import local folder: %v", err)
	}
	if imported.Kind != "folder" || imported.Folder == nil || imported.Folder.ID == "" {
		t.Fatalf("expected imported folder with ID, got %#v", imported)
	}
	folder := imported.Folder
	if _, err := s.Open(
		workspace.OpenRequest{ID: folder.ID, Path: folder.LocalPath, Kind: workspace.KindFolder},
	); err != nil {
		t.Fatalf("open folder runtime: %v", err)
	}
	if _, err := s.GetWorkspace(folder.ID); err != nil {
		t.Fatalf("folder should exist in runtime before rename: %v", err)
	}
	return folder.ID
}

func assertRenamedFolderUnregistered(t *testing.T, s *Service, store *workspacestore.Workspaces, folderID string) {
	t.Helper()
	ctx := context.Background()
	if _, err := store.Get(ctx, folderID); !errors.Is(err, workspace.ErrNotFound) {
		t.Fatalf("stored folder lookup error = %v, want workspace not found", err)
	}
	if _, err := s.GetWorkspace(folderID); err == nil {
		t.Fatal("expected folder to be removed from runtime")
	}
	listed, err := s.ListLocalFolders(ctx, rpc.WorkspaceListLocalFoldersParams{})
	if err != nil {
		t.Fatalf("list local folders: %v", err)
	}
	if len(listed) != 0 {
		t.Fatalf("expected no listed folders, got %#v", listed)
	}
}

func TestDeleteLocalFolder_RemovesRow(t *testing.T) {
	s, store := newFolderHandler(t)
	created, err := store.CreateFolder(
		context.Background(),
		workspacestore.FolderInput{LocalPath: t.TempDir(), NodeID: "node-1"},
	)
	if err != nil {
		t.Fatalf("create folder: %v", err)
	}
	params, err := json.Marshal(rpc.WorkspaceDeleteLocalFolderParams{ID: created.ID})
	if err != nil {
		t.Fatalf("marshal params: %v", err)
	}
	result, err := s.callRPCForTest(context.Background(), rpc.MethodWorkspaceDeleteLocalFolder, params)
	if err != nil {
		t.Fatalf("delete local folder: %v", err)
	}
	if _, ok := result.(rpc.OKResult); !ok {
		t.Fatalf("unexpected result type %T", result)
	}
	if _, err := store.Get(context.Background(), created.ID); err == nil {
		t.Fatal("expected row to be deleted")
	}
}

func TestDeleteLocalFolder_TearsDownOpenFolder(t *testing.T) {
	s, store := newFolderHandler(t)
	folderPath := t.TempDir()
	created, err := store.CreateFolder(
		context.Background(),
		workspacestore.FolderInput{LocalPath: folderPath, NodeID: "node-1"},
	)
	if err != nil {
		t.Fatalf("create folder: %v", err)
	}
	// Simulate the folder being open in the runtime manager after a desktop
	// openProject warmup so the delete teardown branch (watcher + PR tracker)
	// is exercised. Folders are strictly non-git so no real watcher is ever
	// registered, but the manager entry means the delete path must still run
	// the same teardown calls the workspace-close flow uses without panic.
	if _, err := s.Open(
		workspace.OpenRequest{ID: created.ID, Path: folderPath, Kind: workspace.KindFolder},
	); err != nil {
		t.Fatalf("open folder in manager: %v", err)
	}
	if _, err := s.GetWorkspace(created.ID); err != nil {
		t.Fatalf("folder should be open in manager: %v", err)
	}

	params, err := json.Marshal(rpc.WorkspaceDeleteLocalFolderParams{ID: created.ID})
	if err != nil {
		t.Fatalf("marshal params: %v", err)
	}
	if _, err := s.callRPCForTest(context.Background(), rpc.MethodWorkspaceDeleteLocalFolder, params); err != nil {
		t.Fatalf("delete local folder: %v", err)
	}

	if _, err := s.GetWorkspace(created.ID); err == nil {
		t.Fatal("expected folder to be removed from the manager")
	}
	if _, err := store.Get(context.Background(), created.ID); err == nil {
		t.Fatal("expected row to be deleted")
	}
}

func TestDeleteLocalFolder_UnknownID(t *testing.T) {
	s, _ := newFolderHandler(t)
	params, err := json.Marshal(rpc.WorkspaceDeleteLocalFolderParams{ID: "does-not-exist"})
	if err != nil {
		t.Fatalf("marshal params: %v", err)
	}
	// Per Delete convention an unknown id returns a not-found error.
	if _, err := s.callRPCForTest(context.Background(), rpc.MethodWorkspaceDeleteLocalFolder, params); err == nil {
		t.Fatal("expected error for unknown id")
	}
}

func TestDeleteLocalFolder_RejectsEmptyID(t *testing.T) {
	s, _ := newFolderHandler(t)
	params, err := json.Marshal(rpc.WorkspaceDeleteLocalFolderParams{ID: ""})
	if err != nil {
		t.Fatalf("marshal params: %v", err)
	}
	if _, err := s.callRPCForTest(context.Background(), rpc.MethodWorkspaceDeleteLocalFolder, params); err == nil {
		t.Fatal("expected error for empty id")
	}
}
