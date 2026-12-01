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

func TestGitBranchStatusUsesWorkspacePath(t *testing.T) {
	svc := newTestService(t, nil, "node-1")
	root := t.TempDir()
	initTestGitRepoWithCommit(t, root)
	openLocalWorkspace(t, svc, "ws-1", root)
	result, err := svc.callRPCForTest(
		context.Background(),
		rpc.MethodGitBranchStatus,
		json.RawMessage(`{"workspaceId":"ws-1"}`),
	)
	status, ok := result.(git.GitBranchStatus)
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
		rpc.MethodFileRead, rpc.MethodFileList, rpc.MethodFileSearch, rpc.MethodFileWrite,
		rpc.MethodFileDelete, rpc.MethodFileMove, rpc.MethodFileMkdir, rpc.MethodFileDiff,
	}
	for _, name := range want {
		if !registered[name] {
			t.Errorf("%s is not registered", name)
		}
	}
}
