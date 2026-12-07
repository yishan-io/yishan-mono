package pr

import (
	"context"
	"testing"

	"yishan/apps/cli/internal/git"
	"yishan/apps/cli/internal/github"
	"yishan/apps/cli/internal/workspace"
)

func TestWorkspacePRTracker_DefaultBranchClearsPullRequestWithoutLookup(t *testing.T) {
	manager, ws := openTrackedWorkspace(t)
	if err := manager.SetPullRequest(ws.ID, &workspace.PullRequest{Number: 58799, Status: "open"}); err != nil {
		t.Fatal(err)
	}
	tracker := New(TrackerDeps{Instances: manager, Git: git.NewClient()})
	tracker.active[ws.ID] = ws
	stubPushTarget(tracker)
	tracker.branchResolver = func(context.Context, string) (string, error) { return "main", nil }
	tracker.detailResolver = func(context.Context, string, string, string) (github.BranchPullRequestStatus, error) {
		t.Fatal("the default branch must not be looked up on GitHub")
		return github.BranchPullRequestStatus{}, nil
	}

	tracker.RefreshByPath(ws.Path)

	updated, _ := manager.Get(ws.ID)
	if updated.PullRequest != nil {
		t.Fatalf("expected pull request cleared, got %+v", updated.PullRequest)
	}
	if _, ok := tracker.active[ws.ID]; !ok {
		t.Fatal("expected the workspace to stay tracked for later branch switches")
	}
}

func TestWorkspacePRTracker_LooksUpPullRequestInPushRepository(t *testing.T) {
	manager, ws := openTrackedWorkspace(t)
	tracker := New(TrackerDeps{Instances: manager, Git: git.NewClient()})
	tracker.active[ws.ID] = ws
	tracker.targetResolver = func(context.Context, string, string) (git.PushTarget, error) {
		return git.PushTarget{RemoteURL: "git@github.com:me/fork.git", DefaultBranch: "main"}, nil
	}
	tracker.branchResolver = func(context.Context, string) (string, error) { return "feature/x", nil }
	var gotHeadRepository string
	tracker.detailResolver = func(
		_ context.Context, _ string, _ string, headRepository string,
	) (github.BranchPullRequestStatus, error) {
		gotHeadRepository = headRepository
		return github.BranchPullRequestStatus{Found: false}, nil
	}

	tracker.RefreshByPath(ws.Path)

	if gotHeadRepository != "me/fork" {
		t.Fatalf("head repository = %q, want me/fork", gotHeadRepository)
	}
}
