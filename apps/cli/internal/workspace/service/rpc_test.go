package service

import (
	"context"
	"testing"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
)

func TestRegister_RegistersListWorkspaceAndFileMethods(t *testing.T) {
	router := rpc.NewRouter()
	(*Service)(nil).Register(router)
	registered := map[string]bool{}
	for _, info := range router.Methods() {
		registered[info.Name] = true
	}
	want := []string{
		rpc.MethodList,
		rpc.MethodWorkspaceCreate, rpc.MethodWorkspaceClose, rpc.MethodWorkspaceRefreshPullRequest,
		rpc.MethodWorkspaceListPullRequests, rpc.MethodWorkspaceSetActive, rpc.MethodWorkspaceRename,
		rpc.MethodWorkspaceSyncContextLink, rpc.MethodWorkspaceHealth, rpc.MethodWorkspaceOpenProject,
		rpc.MethodWorkspaceCloseProject, rpc.MethodWorkspaceImportLocalPath, rpc.MethodWorkspaceListLocalFolders,
		rpc.MethodWorkspaceAdoptLocalFolders, rpc.MethodWorkspaceDeleteLocalFolder,
		rpc.MethodFileRead, rpc.MethodFileList, rpc.MethodFileSearch, rpc.MethodFileWrite,
		rpc.MethodFileDelete, rpc.MethodFileMove, rpc.MethodFileMkdir, rpc.MethodFileDiff,
	}
	for _, name := range want {
		if !registered[name] {
			t.Errorf("%s is not registered", name)
		}
	}
}

func TestRename_StoresTheDisplayName(t *testing.T) {
	ctx := context.Background()
	svc, store := openRenameTestService(t)
	branch := "feature"
	if err := store.Create(ctx, &workspace.Record{ID: "ws", OrganizationID: "org", ProjectID: "project", NodeID: "node",
		Kind: "worktree", Status: "active", Branch: &branch, LocalPath: t.TempDir()}); err != nil {
		t.Fatalf("create workspace: %v", err)
	}

	if _, err := svc.Rename(ctx, rpc.WorkspaceRenameParams{WorkspaceID: "ws", Name: "  Checkout flow  "}); err != nil {
		t.Fatalf("rename: %v", err)
	}

	row, err := store.Get(ctx, "ws")
	if err != nil {
		t.Fatalf("get workspace: %v", err)
	}
	if row.Name == nil || *row.Name != "Checkout flow" {
		t.Fatalf("name = %v, want Checkout flow", row.Name)
	}
	if _, err := svc.Rename(ctx, rpc.WorkspaceRenameParams{WorkspaceID: "missing", Name: "x"}); err == nil {
		t.Fatal("rename of a missing workspace succeeded")
	}
	if _, err := svc.Rename(ctx, rpc.WorkspaceRenameParams{WorkspaceID: "ws", Name: "  "}); err == nil {
		t.Fatal("rename to a blank name succeeded")
	}
}
