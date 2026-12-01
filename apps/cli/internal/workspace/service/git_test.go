package service

import (
	"context"
	"encoding/json"
	"os/exec"
	"testing"
	"yishan/apps/cli/internal/git"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
)

func TestRegisterGit_RegistersEveryGitMethod(t *testing.T) {
	router := rpc.NewRouter()
	(*Service)(nil).registerGit(router)
	registered := map[string]bool{}
	for _, info := range router.Methods() {
		registered[info.Name] = true
	}
	want := []string{
		rpc.MethodGitInspect,
		rpc.MethodGitInspectPath,
		rpc.MethodGitListChanges,
		rpc.MethodGitTrack,
		rpc.MethodGitUnstage,
		rpc.MethodGitRevert,
		rpc.MethodGitCommit,
		rpc.MethodGitBranchStatus,
		rpc.MethodGitCommitsToTarget,
		rpc.MethodGitBranchDiffSummary,
		rpc.MethodGitCommitDiff,
		rpc.MethodGitBranchDiff,
		rpc.MethodGitBranches,
		rpc.MethodGitPush,
		rpc.MethodGitPublish,
		rpc.MethodGitRenameBranch,
		rpc.MethodGitPrMerge,
		rpc.MethodGitPrClose,
		rpc.MethodGitAuthorName,
	}
	if len(registered) != len(want) {
		t.Fatalf("registered %d git methods, want %d", len(registered), len(want))
	}
	for _, name := range want {
		if !registered[name] {
			t.Errorf("%s is not registered", name)
		}
	}
}

func TestGitBranchStatus_UsesWorkspacePath(t *testing.T) {
	svc := newTestService(t, nil, "node-1")
	root := t.TempDir()
	initTestGitRepoWithCommit(t, root)
	openLocalWorkspace(t, svc, "ws-1", root)
	result, err := svc.callRPCForTest(
		context.Background(),
		rpc.MethodGitBranchStatus,
		json.RawMessage(`{"workspaceId":"ws-1"}`),
	)
	status, ok := result.(git.BranchStatus)
	if err != nil || !ok || status.HasUpstream {
		t.Fatalf("git.branchStatus = %+v, %v; want no upstream", result, err)
	}
}

func TestGitMethods_UnknownWorkspaceIsNotFound(t *testing.T) {
	svc := newTestHandler(t)
	for _, method := range []string{
		rpc.MethodGitBranchStatus,
		rpc.MethodGitTrack,
		rpc.MethodGitPrMerge,
		rpc.MethodGitRenameBranch,
	} {
		_, err := svc.callRPCForTest(context.Background(), method, json.RawMessage(`{"workspaceId":"missing"}`))
		if got := rpc.MapError(err); got == nil || got.Code != rpc.CodeNotFound {
			t.Errorf("%s: error = %#v, want not found", method, got)
		}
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
