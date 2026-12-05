package service

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"testing"
	"time"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
	workspacestore "yishan/apps/cli/internal/workspace/store"
)

func TestCloseFolder_RenamedDirectoryPreservesFiles(t *testing.T) {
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
	if _, err := s.Close(ctx, workspace.CloseCommand{WorkspaceID: folderID}); err != nil {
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
	folder := importFolder(t, s, "", folderPath)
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
	listed, err := s.ListLocalFolders(ctx)
	if err != nil {
		t.Fatalf("list local folders: %v", err)
	}
	if len(listed) != 0 {
		t.Fatalf("expected no listed folders, got %#v", listed)
	}
}

func TestCloseFolder_RemovesRow(t *testing.T) {
	s, store := newFolderHandler(t)
	created, err := store.CreateFolder(
		context.Background(),
		workspacestore.FolderInput{LocalPath: t.TempDir(), NodeID: "node-1"},
	)
	if err != nil {
		t.Fatalf("create folder: %v", err)
	}
	params, err := json.Marshal(workspace.CloseCommand{WorkspaceID: created.ID})
	if err != nil {
		t.Fatalf("marshal params: %v", err)
	}
	result, err := s.callRPCForTest(context.Background(), rpc.MethodWorkspaceClose, params)
	if err != nil {
		t.Fatalf("close folder: %v", err)
	}
	if _, ok := result.(rpc.WorkspaceCloseResult); !ok {
		t.Fatalf("unexpected result type %T", result)
	}
	if _, err := store.Get(context.Background(), created.ID); err == nil {
		t.Fatal("expected row to be deleted")
	}
}

func TestCloseFolder_TearsDownOpenFolder(t *testing.T) {
	s, store := newFolderHandler(t)
	folderPath := t.TempDir()
	created, err := store.CreateFolder(
		context.Background(),
		workspacestore.FolderInput{LocalPath: folderPath, NodeID: "node-1"},
	)
	if err != nil {
		t.Fatalf("create folder: %v", err)
	}
	// Simulate the folder being open in the runtime manager, so the delete teardown branch (watcher + PR tracker)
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

	params, err := json.Marshal(workspace.CloseCommand{WorkspaceID: created.ID})
	if err != nil {
		t.Fatalf("marshal params: %v", err)
	}
	if _, err := s.callRPCForTest(context.Background(), rpc.MethodWorkspaceClose, params); err != nil {
		t.Fatalf("close folder: %v", err)
	}

	if _, err := s.GetWorkspace(created.ID); err == nil {
		t.Fatal("expected folder to be removed from the manager")
	}
	if _, err := store.Get(context.Background(), created.ID); err == nil {
		t.Fatal("expected row to be deleted")
	}
}

func TestCloseFolder_UnknownID(t *testing.T) {
	s, _ := newFolderHandler(t)
	params, err := json.Marshal(workspace.CloseCommand{WorkspaceID: "does-not-exist"})
	if err != nil {
		t.Fatalf("marshal params: %v", err)
	}
	if _, err := s.callRPCForTest(context.Background(), rpc.MethodWorkspaceClose, params); err == nil {
		t.Fatal("expected error for unknown id")
	}
}

func TestCloseFolder_StopsAgents(t *testing.T) {
	s, store := newFolderHandler(t)
	folder := importFolder(t, s, "", t.TempDir())
	var began, committed, aborted int
	stopErr := errors.New("agent does not stop")
	s.SetAgentCleanupLifecycle(func(_ context.Context, workspaceID string) (AgentCleanup, error) {
		if workspaceID != folder.ID {
			t.Errorf("cleanup of %q, want %q", workspaceID, folder.ID)
		}
		began++
		return testAgentCleanup{abort: func() { aborted++ }, commit: func() { committed++ }}, stopErr
	})

	_, err := s.Close(t.Context(), workspace.CloseCommand{WorkspaceID: folder.ID})
	if !errors.Is(err, stopErr) || began != 1 || aborted != 1 || committed != 0 {
		t.Fatalf("failed close: err %v, began %d, aborted %d, committed %d", err, began, aborted, committed)
	}
	if _, err := s.GetWorkspace(folder.ID); err != nil {
		t.Fatalf("folder must stay open when its agents do not stop: %v", err)
	}

	stopErr = nil
	if _, err := s.Close(t.Context(), workspace.CloseCommand{WorkspaceID: folder.ID}); err != nil {
		t.Fatalf("close folder: %v", err)
	}
	if began != 2 || aborted != 1 || committed != 1 {
		t.Fatalf("close: began %d, aborted %d, committed %d", began, aborted, committed)
	}
	if _, err := store.Get(t.Context(), folder.ID); !errors.Is(err, workspace.ErrNotFound) {
		t.Fatalf("stored folder lookup error = %v, want workspace not found", err)
	}
}

func TestClose_PublishesClosedSnapshotChange(t *testing.T) {
	s, store := newFolderHandler(t)
	created, err := store.CreateFolder(
		context.Background(),
		workspacestore.FolderInput{LocalPath: t.TempDir(), NodeID: "node-1"},
	)
	if err != nil {
		t.Fatalf("create folder: %v", err)
	}
	subscriptionID, events := s.deps.Events.Subscribe()
	defer s.deps.Events.Unsubscribe(subscriptionID)

	if _, err := s.Close(context.Background(), workspace.CloseCommand{WorkspaceID: created.ID}); err != nil {
		t.Fatalf("close folder: %v", err)
	}

	deadline := time.After(time.Second)
	for {
		select {
		case event := <-events:
			payload, _ := event.Payload.(map[string]any)
			if event.Topic == "workspace.snapshot.changed" && payload["change"] == "closed" {
				if payload["workspaceId"] != created.ID {
					t.Fatalf("payload = %#v, want workspaceId %s", payload, created.ID)
				}
				return
			}
		case <-deadline:
			t.Fatal("no closed snapshot change was published")
		}
	}
}
