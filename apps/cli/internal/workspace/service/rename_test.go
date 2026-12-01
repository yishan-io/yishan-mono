package service

import (
	"context"
	"os/exec"
	"testing"
	workspacestore "yishan/apps/cli/internal/workspace/store"

	"yishan/apps/cli/internal/files"
	"yishan/apps/cli/internal/git"
	"yishan/apps/cli/internal/platform/sqlite"
	"yishan/apps/cli/internal/rpc"
	terminal "yishan/apps/cli/internal/terminal"
	"yishan/apps/cli/internal/workspace"
	"yishan/apps/cli/internal/workspace/instance"
)

func openRenameTestService(t *testing.T) (*Service, *workspacestore.WorkspaceStore) {
	t.Helper()
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	if err := sqlite.Migrate(database); err != nil {
		t.Fatalf("migrate database: %v", err)
	}
	store := workspacestore.NewWorkspaceStore(database)
	filesService := files.NewFileService()
	return NewService(Deps{
		Store:     store,
		Registry:  instance.NewRegistry(filesService),
		Files:     filesService,
		Git:       git.NewGitService(),
		Terminals: terminal.NewManager(),
	}), store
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

func TestRenameBranch_RecordsTheNewBranchOnTheRow(t *testing.T) {
	ctx := context.Background()
	svc, store := openRenameTestService(t)
	repo := t.TempDir()
	for _, args := range [][]string{
		{"init", "-b", "old-branch", repo},
		{"-C", repo, "-c", "user.email=t@example.com", "-c", "user.name=t", "commit", "--allow-empty", "-m", "init"},
	} {
		if output, err := exec.Command("git", args...).CombinedOutput(); err != nil {
			t.Fatalf("git %v: %v\n%s", args, err, output)
		}
	}
	branch := "old-branch"
	if err := store.Create(ctx, &workspace.Record{ID: "ws", OrganizationID: "org", ProjectID: "project", NodeID: "node",
		Kind: "worktree", Status: "active", Branch: &branch, LocalPath: repo}); err != nil {
		t.Fatalf("create workspace: %v", err)
	}
	if _, err := svc.Open(workspace.OpenRequest{ID: "ws", Path: repo, Kind: workspace.KindWorktree}); err != nil {
		t.Fatalf("open workspace: %v", err)
	}

	if _, err := svc.RenameBranch(
		ctx,
		rpc.GitRenameBranchParams{WorkspaceID: "ws", NextBranch: "new-branch"},
	); err != nil {
		t.Fatalf("rename branch: %v", err)
	}

	row, err := store.Get(ctx, "ws")
	if err != nil {
		t.Fatalf("get workspace: %v", err)
	}
	if row.Branch == nil || *row.Branch != "new-branch" {
		t.Fatalf("branch = %v, want new-branch", row.Branch)
	}
}
