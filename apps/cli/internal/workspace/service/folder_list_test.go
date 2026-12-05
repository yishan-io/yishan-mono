package service

import (
	"context"
	"testing"

	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
	workspacestore "yishan/apps/cli/internal/workspace/store"
)

func TestWorkspaceListLocalFolders_ListsEveryFolder(t *testing.T) {
	s, store := newFolderHandler(t)
	for range 2 {
		if _, err := store.CreateFolder(
			context.Background(),
			workspacestore.FolderInput{LocalPath: t.TempDir(), NodeID: "node-1"},
		); err != nil {
			t.Fatalf("create folder: %v", err)
		}
	}
	result, err := s.callRPCForTest(context.Background(), rpc.MethodWorkspaceListLocalFolders, nil)
	if err != nil {
		t.Fatalf("list folders: %v", err)
	}
	if rows := result.([]workspace.Record); len(rows) != 2 {
		t.Fatalf("expected both folders, got %#v", rows)
	}
}
