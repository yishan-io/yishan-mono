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
		rpc.MethodWorkspaceUpdate,
		rpc.MethodWorkspaceHealth,
		rpc.MethodWorkspaceListLocalFolders,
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
	if err := store.Create(ctx, &workspace.Record{ID: "ws", ProjectID: "project", NodeID: "node",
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
	if row.Name != "Checkout flow" {
		t.Fatalf("name = %v, want Checkout flow", row.Name)
	}
	if _, err := svc.Rename(ctx, rpc.WorkspaceRenameParams{WorkspaceID: "missing", Name: "x"}); err == nil {
		t.Fatal("rename of a missing workspace succeeded")
	}
	if _, err := svc.Rename(ctx, rpc.WorkspaceRenameParams{WorkspaceID: "ws", Name: "  "}); err == nil {
		t.Fatal("rename to a blank name succeeded")
	}
}

func TestUpdate_StoresNameAndFolderLook(t *testing.T) {
	ctx := context.Background()
	svc, store := openRenameTestService(t)
	if err := store.Create(ctx, &workspace.Record{ID: "ws", NodeID: "node",
		Kind: workspace.KindFolder, Status: "active", LocalPath: t.TempDir(), Name: "notes"}); err != nil {
		t.Fatalf("create workspace: %v", err)
	}
	name, icon, color := " Review bot ", "bot", " #40A02B "
	params := rpc.WorkspaceUpdateParams{WorkspaceID: "ws", Name: &name, Icon: &icon, Color: &color}
	if _, err := svc.Update(ctx, params); err != nil {
		t.Fatalf("update: %v", err)
	}
	row, err := store.Get(ctx, "ws")
	if err != nil {
		t.Fatalf("get workspace: %v", err)
	}
	if row.Name != "Review bot" || row.Icon != "bot" || row.Color != "#40A02B" {
		t.Fatalf("row = %q %q %q", row.Name, row.Icon, row.Color)
	}

	nextColor := "#1E66F5"
	if _, err := svc.Update(ctx, rpc.WorkspaceUpdateParams{WorkspaceID: "ws", Color: &nextColor}); err != nil {
		t.Fatalf("update color only: %v", err)
	}
	if row, _ = store.Get(ctx, "ws"); row.Name != "Review bot" || row.Icon != "bot" || row.Color != nextColor {
		t.Fatalf("a field left out changed: %#v", row)
	}

	blank := "  "
	if _, err := svc.Update(ctx, rpc.WorkspaceUpdateParams{WorkspaceID: "ws", Name: &blank}); err == nil {
		t.Fatal("update to a blank name succeeded")
	}
	if _, err := svc.Update(ctx, rpc.WorkspaceUpdateParams{WorkspaceID: "missing", Icon: &icon}); err == nil {
		t.Fatal("update of a missing workspace succeeded")
	}
}
