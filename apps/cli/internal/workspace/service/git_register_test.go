package service

import (
	"context"
	"encoding/json"
	"testing"

	"yishan/apps/cli/internal/git"
	"yishan/apps/cli/internal/rpc"
)

func TestRegisterGit_RegistersEveryGitMethod(t *testing.T) {
	router := rpc.NewRouter()
	(*Service)(nil).registerGit(router)
	registered := map[string]bool{}
	for _, info := range router.Methods() {
		registered[info.Name] = true
	}
	want := []string{
		rpc.MethodGitStatus,
		rpc.MethodGitInspect,
		rpc.MethodGitInspectPath,
		rpc.MethodGitListChanges,
		rpc.MethodGitTrack,
		rpc.MethodGitUnstage,
		rpc.MethodGitRevert,
		rpc.MethodGitCommit,
		rpc.MethodGitBranchStatus,
		rpc.MethodGitBranchPullRequest,
		rpc.MethodGitCommitsToTarget,
		rpc.MethodGitBranchDiffSummary,
		rpc.MethodGitCommitDiff,
		rpc.MethodGitBranchDiff,
		rpc.MethodGitBranches,
		rpc.MethodGitPush,
		rpc.MethodGitPublish,
		rpc.MethodGitRenameBranch,
		rpc.MethodGitRemoveBranch,
		rpc.MethodGitPrMerge,
		rpc.MethodGitPrClose,
		rpc.MethodGitWorktreeCreate,
		rpc.MethodGitWorktreeRemove,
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

func TestGitStatusUsesWorkspacePath(t *testing.T) {
	svc := newTestService(t, nil, "node-1")
	root := t.TempDir()
	initTestGitRepoWithCommit(t, root)
	openLocalWorkspace(t, svc, "ws-1", root)
	result, err := svc.callRPCForTest(
		context.Background(),
		rpc.MethodGitStatus,
		json.RawMessage(`{"workspaceId":"ws-1"}`),
	)
	status, ok := result.(git.GitStatusResponse)
	if err != nil || !ok || status.Branch != "main" {
		t.Fatalf("git.status = %+v, %v; want branch main", result, err)
	}
}

func TestGitMethods_UnknownWorkspaceIsNotFound(t *testing.T) {
	svc := newTestHandler(t)
	for _, method := range []string{
		rpc.MethodGitStatus,
		rpc.MethodGitTrack,
		rpc.MethodGitPrMerge,
		rpc.MethodGitRenameBranch,
	} {
		_, err := svc.callRPCForTest(context.Background(), method, json.RawMessage(`{"workspaceId":"missing"}`))
		if got := rpc.MapRPCError(err); got == nil || got.Code != rpc.CodeNotFound {
			t.Errorf("%s: error = %#v, want not found", method, got)
		}
	}
}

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
		rpc.MethodFileRead, rpc.MethodFileList, rpc.MethodFileSearch, rpc.MethodFileStat, rpc.MethodFileWrite,
		rpc.MethodFileDelete, rpc.MethodFileMove, rpc.MethodFileMkdir, rpc.MethodFileDiff,
		rpc.MethodGitStatus,
	}
	for _, name := range want {
		if !registered[name] {
			t.Errorf("%s is not registered", name)
		}
	}
}
