package pr

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"yishan/apps/cli/internal/git"
	"yishan/apps/cli/internal/github"
	"yishan/apps/cli/internal/workspace"
	"yishan/apps/cli/internal/workspace/instance"
)

func TestWorkspacePRTracker_BindsActivePullRequest(t *testing.T) {
	manager, ws := openTrackedWorkspace(t)
	tracker := New(TrackerDeps{Instances: manager, Git: git.NewClient()})
	tracker.active[ws.ID] = ws
	stubPushTarget(tracker)
	tracker.branchResolver = func(context.Context, string) (string, error) {
		return "feature/test", nil
	}
	stubDetails(tracker, func(context.Context, string, string, string) (github.BranchPullRequestStatus, error) {
		return github.BranchPullRequestStatus{
			Found:          true,
			Number:         42,
			Title:          "Add tracker",
			URL:            "https://github.com/acme/repo/pull/42",
			State:          "OPEN",
			ReviewDecision: "REVIEW_REQUIRED",
			HeadRefName:    "feature/test",
			BaseRefName:    "main",
		}, nil
	})

	tracker.RefreshByPath(ws.Path)

	updated, ok := manager.Get(ws.ID)
	if !ok {
		t.Fatalf("GetWorkspace: not found")
	}
	if updated.PullRequest == nil {
		t.Fatal("expected bound pull request")
	}
	if updated.PullRequest.Status != "review" {
		t.Fatalf("expected review status, got %+v", updated.PullRequest)
	}
	if updated.PullRequest.NameWithOwner != "acme/repo" {
		t.Fatalf("expected nameWithOwner from the PR URL, got %+v", updated.PullRequest)
	}
	if _, ok := tracker.active[ws.ID]; !ok {
		t.Fatalf("expected workspace %q to remain active", ws.ID)
	}
}

func TestWorkspacePRTracker_StopsTrackingMergedPullRequest(t *testing.T) {
	manager, ws := openTrackedWorkspace(t)
	tracker := New(TrackerDeps{Instances: manager, Git: git.NewClient()})
	tracker.active[ws.ID] = ws
	stubPushTarget(tracker)
	tracker.branchResolver = func(context.Context, string) (string, error) {
		return "feature/test", nil
	}
	stubDetails(tracker, func(context.Context, string, string, string) (github.BranchPullRequestStatus, error) {
		return github.BranchPullRequestStatus{
			Found:       true,
			Number:      99,
			Title:       "Merged PR",
			URL:         "https://github.com/acme/repo/pull/99",
			State:       "MERGED",
			MergedAt:    "2026-01-01T00:00:00Z",
			HeadRefName: "feature/test",
			BaseRefName: "main",
		}, nil
	})

	tracker.RefreshByPath(ws.Path)

	updated, ok := manager.Get(ws.ID)
	if !ok {
		t.Fatalf("GetWorkspace: not found")
	}
	if updated.PullRequest == nil || updated.PullRequest.Status != "merged" || !updated.PullRequest.Complete {
		t.Fatalf("expected merged completed pull request, got %+v", updated.PullRequest)
	}
	if _, ok := tracker.active[ws.ID]; ok {
		t.Fatalf("expected workspace %q to be removed from active set", ws.ID)
	}
}

func TestWorkspacePRTracker_ClearsMissingPullRequest(t *testing.T) {
	manager, ws := openTrackedWorkspace(t)
	if err := manager.SetPullRequest(ws.ID, &workspace.PullRequest{Number: 1, Status: "open"}); err != nil {
		t.Fatalf("SetPullRequest: %v", err)
	}
	tracker := New(TrackerDeps{Instances: manager, Git: git.NewClient()})
	tracker.active[ws.ID] = ws
	stubPushTarget(tracker)
	tracker.branchResolver = func(context.Context, string) (string, error) {
		return "feature/test", nil
	}
	stubDetails(tracker, func(context.Context, string, string, string) (github.BranchPullRequestStatus, error) {
		return github.BranchPullRequestStatus{Found: false}, nil
	})

	tracker.RefreshByPath(ws.Path)

	updated, ok := manager.Get(ws.ID)
	if !ok {
		t.Fatalf("GetWorkspace: not found")
	}
	if updated.PullRequest != nil {
		t.Fatalf("expected pull request to be cleared, got %+v", updated.PullRequest)
	}
	// When no PR is found the workspace stays active so future PRs can be detected.
	if _, ok := tracker.active[ws.ID]; !ok {
		t.Fatalf("expected workspace %q to remain active when no PR found", ws.ID)
	}
}

func TestWorkspacePRTracker_DisablesTrackingForNonGitHubRepository(t *testing.T) {
	manager, ws := openTrackedWorkspace(t)
	if err := manager.SetPullRequest(ws.ID, &workspace.PullRequest{Number: 1, Status: "open"}); err != nil {
		t.Fatalf("SetPullRequest: %v", err)
	}
	tracker := New(TrackerDeps{Instances: manager, Git: git.NewClient()})
	tracker.active[ws.ID] = ws
	stubPushTarget(tracker)
	tracker.branchResolver = func(context.Context, string) (string, error) {
		return "feature/test", nil
	}
	stubDetails(tracker, func(context.Context, string, string, string) (github.BranchPullRequestStatus, error) {
		return github.BranchPullRequestStatus{}, fmt.Errorf("%w: no git remotes found", github.ErrUnsupportedRepository)
	})

	tracker.RefreshByPath(ws.Path)

	updated, ok := manager.Get(ws.ID)
	if !ok {
		t.Fatalf("GetWorkspace: not found")
	}
	if updated.PullRequest != nil {
		t.Fatalf("expected pull request to be cleared for non-GitHub repo, got %+v", updated.PullRequest)
	}
	if _, ok := tracker.active[ws.ID]; ok {
		t.Fatalf("expected workspace %q to be removed from active set", ws.ID)
	}
}

func TestWorkspacePRTracker_BlocksRefreshAfterWorkspaceIsReclassifiedAsFolder(t *testing.T) {
	manager, ws := openTrackedWorkspace(t)
	var eventWrites atomic.Int32
	var persistWrites atomic.Int32
	tracker := New(TrackerDeps{
		Instances: manager,
		Git:       git.NewClient(),
		OnPullRequestUpdated: func(UpdatedEvent) {
			eventWrites.Add(1)
		},
		PersistPR: func(context.Context, string, *workspace.PullRequest) error {
			persistWrites.Add(1)
			return nil
		},
	})
	tracker.active[ws.ID] = ws
	stubPushTarget(tracker)
	tracker.branchResolver = func(context.Context, string) (string, error) {
		return "feature/test", nil
	}
	refreshStarted := make(chan struct{})
	releaseRefresh := make(chan struct{})
	stubDetails(tracker, func(context.Context, string, string, string) (github.BranchPullRequestStatus, error) {
		close(refreshStarted)
		<-releaseRefresh
		return github.BranchPullRequestStatus{
			Found: true, Number: 42, Title: "Stale PR", State: "OPEN", HeadRefName: "feature/test", BaseRefName: "main",
		}, nil
	})

	refreshDone := make(chan struct{})
	go func() {
		tracker.RefreshByPath(ws.Path)
		close(refreshDone)
	}()
	<-refreshStarted

	tracker.StopTracking(ws.ID)
	manager.Open(
		workspace.Workspace{
			ID: ws.ID, Path: ws.Path, Kind: workspace.KindPrimary, NonGit: true, State: workspace.StateActive,
		},
	)
	close(releaseRefresh)
	<-refreshDone

	updated, ok := manager.Get(ws.ID)
	if !ok {
		t.Fatal("expected reclassified folder workspace to remain open")
	}
	if updated.PullRequest != nil {
		t.Fatalf("folder pull request = %#v, want nil", updated.PullRequest)
	}
	if got := eventWrites.Load(); got != 0 {
		t.Fatalf("event writes = %d, want 0", got)
	}
	if got := persistWrites.Load(); got != 0 {
		t.Fatalf("persist writes = %d, want 0", got)
	}
}

func TestWorkspacePRTracker_SkipsOverlappingRefreshes(t *testing.T) {
	manager, ws := openTrackedWorkspace(t)
	tracker := New(TrackerDeps{Instances: manager, Git: git.NewClient()})
	tracker.active[ws.ID] = ws
	stubPushTarget(tracker)
	tracker.branchResolver = func(context.Context, string) (string, error) {
		return "feature/test", nil
	}
	var resolverCalls atomic.Int32
	started := make(chan struct{}, 1)
	release := make(chan struct{})
	stubDetails(tracker, func(context.Context, string, string, string) (github.BranchPullRequestStatus, error) {
		resolverCalls.Add(1)
		started <- struct{}{}
		<-release
		return github.BranchPullRequestStatus{Found: false}, nil
	})

	// Start goroutine 1 and wait until it is inside detailResolver so that
	// the in-flight guard is definitely set before goroutine 2 starts.
	var wg sync.WaitGroup
	wg.Add(1)
	go func() {
		defer wg.Done()
		tracker.RefreshByPath(ws.Path)
	}()
	<-started // goroutine 1 holds the in-flight lock

	// Goroutine 2 must see the in-flight guard and skip without calling detailResolver.
	done := make(chan struct{})
	go func() {
		tracker.RefreshByPath(ws.Path)
		close(done)
	}()
	<-done // goroutine 2 returns immediately (skipped)

	// Let goroutine 1 finish.
	close(release)
	wg.Wait()

	if got := resolverCalls.Load(); got != 1 {
		t.Fatalf("expected one resolver call, got %d", got)
	}
}

func TestWorkspacePRTracker_ClearsPullRequestWhenHeadCannotBeResolved(t *testing.T) {
	manager, ws := openTrackedWorkspace(t)
	if err := manager.SetPullRequest(ws.ID, &workspace.PullRequest{Number: 1, Status: "open"}); err != nil {
		t.Fatalf("SetPullRequest: %v", err)
	}

	tracker := New(TrackerDeps{Instances: manager, Git: git.NewClient()})
	tracker.active[ws.ID] = ws
	stubPushTarget(tracker)
	tracker.branchResolver = func(context.Context, string) (string, error) {
		return "", git.ErrNotOnBranch
	}

	tracker.RefreshByPath(ws.Path)

	updated, ok := manager.Get(ws.ID)
	if !ok {
		t.Fatalf("GetWorkspace: not found")
	}
	if updated.PullRequest != nil {
		t.Fatalf("expected pull request to be cleared when HEAD is unresolved, got %+v", updated.PullRequest)
	}
	if _, ok := tracker.active[ws.ID]; ok {
		t.Fatalf("expected workspace %q to be removed from active set", ws.ID)
	}
}

// waitForUntracked polls until the workspace is absent from the active set
// (the immediate refresh drops unsupported workspaces) or a deadline passes.
func waitForUntracked(tracker *Tracker, workspaceID string) bool {
	deadline := time.Now().Add(5 * time.Second)
	for {
		tracker.mu.Lock()
		_, tracked := tracker.active[workspaceID]
		tracker.mu.Unlock()
		if !tracked {
			return true
		}
		if time.Now().After(deadline) {
			return false
		}
		time.Sleep(5 * time.Millisecond)
	}
}

func TestWorkspacePRTracker_EnsureTrackedSkipsUnsupportedProvider(t *testing.T) {
	manager, ws := openTrackedWorkspace(t)
	tracker := New(TrackerDeps{Instances: manager, Git: git.NewClient()})
	tracker.inspectResolver = func(context.Context, string) (git.InspectResult, error) {
		return git.InspectResult{
			IsGitRepository: true,
			RemoteURL:       "git@bitbucket.org:acme/repo.git",
			CurrentBranch:   "feature/test",
		}, nil
	}

	tracker.EnsureTracked(ws.Path, true)

	if !waitForUntracked(tracker, ws.ID) {
		t.Fatalf("expected workspace %q to remain untracked for unsupported provider", ws.ID)
	}
}

func TestWorkspacePRTracker_EnsureTrackedSkipsWorkspaceWithoutRemote(t *testing.T) {
	manager, ws := openTrackedWorkspace(t)
	tracker := New(TrackerDeps{Instances: manager, Git: git.NewClient()})
	tracker.inspectResolver = func(context.Context, string) (git.InspectResult, error) {
		return git.InspectResult{
			IsGitRepository: true,
			CurrentBranch:   "feature/test",
		}, nil
	}

	tracker.EnsureTracked(ws.Path, true)

	if !waitForUntracked(tracker, ws.ID) {
		t.Fatalf("expected workspace %q to remain untracked without remote", ws.ID)
	}
}

func TestWorkspacePRTracker_PublishesTypedUpdateOnMeaningfulChange(t *testing.T) {
	manager, ws := openTrackedWorkspace(t)
	published := make(chan UpdatedEvent, 1)
	tracker := New(
		TrackerDeps{
			Instances: manager,
			Git:       git.NewClient(),
			OnPullRequestUpdated: func(event UpdatedEvent) {
				published <- event
			},
		},
	)
	tracker.active[ws.ID] = ws
	stubPushTarget(tracker)
	tracker.branchResolver = func(context.Context, string) (string, error) {
		return "feature/test", nil
	}
	stubDetails(tracker, func(context.Context, string, string, string) (github.BranchPullRequestStatus, error) {
		return github.BranchPullRequestStatus{
			Found:       true,
			Number:      42,
			Title:       "Add tracker",
			URL:         "https://github.com/acme/repo/pull/42",
			State:       "OPEN",
			HeadRefName: "feature/test",
			BaseRefName: "main",
		}, nil
	})

	tracker.RefreshByPath(ws.Path)

	select {
	case event := <-published:
		if event.WorkspaceID != ws.ID || event.WorkspaceWorktreePath != ws.Path {
			t.Fatalf("unexpected published event: %+v", event)
		}
		if event.PullRequest == nil || event.PullRequest.Number != 42 {
			t.Fatalf("unexpected pull request payload: %+v", event.PullRequest)
		}
	case <-time.After(time.Second):
		t.Fatal("timed out waiting for typed pull request update")
	}
}

// TestWorkspacePRTracker_StopStopsScheduleLoop covers the shutdown exit
// criterion: Stop ends the schedule loop and waits for it, instead of leaving
// it probing forever.
func TestWorkspacePRTracker_StopStopsScheduleLoop(t *testing.T) {
	manager, ws := openTrackedWorkspace(t)
	tracker := New(TrackerDeps{Instances: manager, Git: git.NewClient()})
	tracker.inspectResolver = func(context.Context, string) (git.InspectResult, error) {
		return git.InspectResult{
			IsGitRepository: true,
			RemoteURL:       "git@github.com:acme/repo.git",
			CurrentBranch:   "feature/test",
		}, nil
	}
	tracker.EnsureTracked(ws.Path, false)

	// Ensure the poll loop goroutine has actually started before stopping.
	tracker.mu.Lock()
	started := tracker.started
	tracker.mu.Unlock()
	if !started {
		t.Fatal("expected the schedule loop to be started by EnsureTracked")
	}

	stopped := make(chan struct{})
	go func() {
		tracker.Stop()
		tracker.Stop() // safe to call multiple times
		close(stopped)
	}()
	select {
	case <-stopped:
	case <-time.After(time.Second):
		t.Fatal("expected Stop to end the schedule loop")
	}
	if tracker.ctx.Err() == nil {
		t.Fatal("expected Stop to cancel the tracker context")
	}
}

// TestWorkspacePRTracker_EnsureTrackedRefreshesImmediately covers the
// refreshImmediately flag: a tracked workspace gets an immediate refresh, not
// only the next poll tick.
func TestWorkspacePRTracker_EnsureTrackedRefreshesImmediately(t *testing.T) {
	manager, ws := openTrackedWorkspace(t)
	tracker := New(TrackerDeps{Instances: manager, Git: git.NewClient()})
	tracker.inspectResolver = func(context.Context, string) (git.InspectResult, error) {
		return git.InspectResult{
			IsGitRepository: true,
			RemoteURL:       "git@github.com:acme/repo.git",
			CurrentBranch:   "feature/test",
		}, nil
	}
	stubPushTarget(tracker)
	tracker.branchResolver = func(context.Context, string) (string, error) {
		return "feature/test", nil
	}
	stubDetails(tracker, func(context.Context, string, string, string) (github.BranchPullRequestStatus, error) {
		return github.BranchPullRequestStatus{
			Found:       true,
			Number:      42,
			Title:       "Add tracker",
			URL:         "https://github.com/acme/repo/pull/42",
			State:       "OPEN",
			HeadRefName: "feature/test",
			BaseRefName: "main",
		}, nil
	})

	tracker.EnsureTracked(ws.Path, true)

	deadline := time.Now().Add(time.Second)
	for time.Now().Before(deadline) {
		updated, ok := manager.Get(ws.ID)
		if ok && updated.PullRequest != nil && updated.PullRequest.Number == 42 {
			return
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatal("expected immediate refresh to bind the pull request")
}

func openTrackedWorkspace(t *testing.T) (*instance.Registry, workspace.Workspace) {
	t.Helper()
	root := t.TempDir()
	if resolved, err := filepath.EvalSymlinks(root); err == nil {
		root = resolved
	}
	if err := os.MkdirAll(filepath.Join(root, ".git"), 0o755); err != nil {
		t.Fatalf("mkdir .git: %v", err)
	}
	registry := instance.NewRegistry()
	ws := registry.Open(workspace.Workspace{ID: "workspace-1", Path: root, State: workspace.StateActive})
	return registry, ws
}

// stubPushTarget makes every branch push to acme/repo with main as the
// default branch, since test workspaces are not real git repositories, and
// acme/repo the repository gh resolves.
func stubPushTarget(tracker *Tracker) {
	tracker.targetResolver = func(context.Context, string, string) (git.PushTarget, error) {
		return git.PushTarget{RemoteURL: "https://github.com/acme/repo.git", DefaultBranch: "main"}, nil
	}
	tracker.repositoryResolver = func(context.Context, string) (string, error) { return "acme/repo", nil }
}

// stubDetails answers batched pull request reads with lookup: branch targets
// through it, number targets as not found; gh resolves acme/repo.
func stubDetails(
	tracker *Tracker,
	lookup func(
		ctx context.Context, root string, branch string, headRepository string,
	) (github.BranchPullRequestStatus, error),
) {
	tracker.repositoryResolver = func(context.Context, string) (string, error) { return "acme/repo", nil }
	tracker.detailsResolver = func(
		ctx context.Context, query github.PullRequestQuery,
	) (github.PullRequestDetails, error) {
		details := github.PullRequestDetails{}
		for _, target := range query.Targets {
			if target.Branch == "" {
				details.PullRequests = append(details.PullRequests, github.BranchPullRequestStatus{})
				continue
			}
			status, err := lookup(ctx, query.Root, target.Branch, target.HeadRepository)
			if err != nil {
				return github.PullRequestDetails{}, err
			}
			details.PullRequests = append(details.PullRequests, status)
		}
		return details, nil
	}
}
