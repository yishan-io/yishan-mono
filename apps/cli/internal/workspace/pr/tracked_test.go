package pr

import (
	"context"
	"slices"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"yishan/apps/cli/internal/git"
	"yishan/apps/cli/internal/github"
	"yishan/apps/cli/internal/workspace"
	"yishan/apps/cli/internal/workspace/instance"
)

// fakeRepository answers batched reads from pullRequests, keyed by
// "owner/name#number" for number targets and "owner/name@branch" for branch
// targets, and records every query.
type fakeRepository struct {
	mu           sync.Mutex
	pullRequests map[string]github.BranchPullRequestStatus
	queries      []github.PullRequestQuery
	tracked      []workspace.TrackedPullRequest
	untracked    []string
	events       []TrackedUpdatedEvent
}

func (f *fakeRepository) read(_ context.Context, query github.PullRequestQuery) (github.PullRequestDetails, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.queries = append(f.queries, query)
	details := github.PullRequestDetails{}
	for _, target := range query.Targets {
		key := query.NameWithOwner + "@" + target.Branch
		if target.Number > 0 {
			key = query.NameWithOwner + "#" + strconv.Itoa(target.Number)
		}
		details.PullRequests = append(details.PullRequests, f.pullRequests[key])
	}
	return details, nil
}

func openPullRequest(repository string, number int, branch string) github.BranchPullRequestStatus {
	return github.BranchPullRequestStatus{
		Found:         true,
		Number:        number,
		NameWithOwner: repository,
		State:         "OPEN",
		HeadRefName:   branch,
		URL: "https://github.com/" + repository + "/pull/" + strconv.Itoa(
			number,
		),
		HeadSHA: "sha" + strconv.Itoa(number),
	}
}

// newRegistryTracker opens workspaces ws-0..ws-(count-1) on feature branches
// of acme/repo, tracks them, and answers reads from a fakeRepository.
func newRegistryTracker(t *testing.T, count int) (*Tracker, []workspace.Workspace, *fakeRepository) {
	t.Helper()
	registry := instance.NewRegistry()
	repository := &fakeRepository{pullRequests: map[string]github.BranchPullRequestStatus{}}
	tracker := New(TrackerDeps{
		Instances: registry, Git: git.NewClient(),
		TrackPR: func(_ context.Context, _ string, entry workspace.TrackedPullRequest) error {
			repository.mu.Lock()
			defer repository.mu.Unlock()
			repository.tracked = append(repository.tracked, entry)
			return nil
		},
		UntrackPR: func(_ context.Context, _ string, nameWithOwner string, number int) error {
			repository.mu.Lock()
			defer repository.mu.Unlock()
			repository.untracked = append(repository.untracked, nameWithOwner+"#"+strconv.Itoa(number))
			return nil
		},
		OnTrackedUpdated: func(event TrackedUpdatedEvent) {
			repository.mu.Lock()
			defer repository.mu.Unlock()
			repository.events = append(repository.events, event)
		},
	})
	t.Cleanup(tracker.Stop)
	stubPushTarget(tracker)
	tracker.branchResolver = func(_ context.Context, root string) (string, error) {
		return "feature/" + root[strings.LastIndex(root, "-")+1:], nil
	}
	tracker.detailsResolver = repository.read
	workspaces := make([]workspace.Workspace, 0, count)
	for index := range count {
		id := "ws-" + strconv.Itoa(index)
		ws := registry.Open(workspace.Workspace{ID: id, Path: t.TempDir() + "/" + id, State: workspace.StateActive})
		tracker.active[ws.ID] = ws
		workspaces = append(workspaces, ws)
	}
	return tracker, workspaces, repository
}

func TestTracker_WatchReadsAndListsARegisteredPullRequest(t *testing.T) {
	tracker, workspaces, repository := newRegistryTracker(t, 1)
	repository.pullRequests["acme/repo@feature/0"] = openPullRequest("acme/repo", 1, "feature/0")
	repository.pullRequests["acme/other#7"] = openPullRequest("acme/other", 7, "agent-branch")
	repository.pullRequests["acme/repo#9"] = openPullRequest("acme/repo", 9, "other")
	tracker.RefreshByPath(workspaces[0].Path)

	entry, err := tracker.Watch(context.Background(), WatchRequest{
		WorkspaceID: "ws-0", Reference: "https://github.com/acme/other/pull/7",
		Source: workspace.PullRequestSourceAgent, OriginTabID: "tab-1", OriginSessionID: "session-1",
	})
	if err != nil || entry.PullRequest.Number != 7 || entry.OriginSessionID != "session-1" {
		t.Fatalf("Watch = %+v, %v", entry, err)
	}
	if _, err := tracker.Watch(context.Background(), WatchRequest{
		WorkspaceID: "ws-0", Reference: "#9", Source: workspace.PullRequestSourceUser,
	}); err != nil {
		t.Fatalf("a bare number belongs to the repository gh resolves: %v", err)
	}
	again, _ := tracker.Watch(context.Background(), WatchRequest{
		WorkspaceID: "ws-0", Reference: "acme/other#7", Source: workspace.PullRequestSourceUser,
	})
	if again.Source != workspace.PullRequestSourceAgent || again.OriginSessionID != "session-1" {
		t.Fatalf("registering again keeps the first source and origin, got %+v", again)
	}

	listed := tracker.ListTracked("ws-0")
	numbers := make([]int, 0, len(listed))
	for _, entry := range listed {
		numbers = append(numbers, entry.PullRequest.Number)
	}
	if !slices.Equal(numbers, []int{1, 9, 7}) || listed[0].Source != workspace.PullRequestSourceBranch {
		t.Fatalf("expected the branch pull request first, then newest number first, got %+v", listed)
	}
	if len(repository.tracked) != 3 || len(repository.events) != 3 {
		t.Fatalf("each registration is persisted and reported, got %d, %d",
			len(repository.tracked), len(repository.events))
	}
}

func TestTracker_WatchRejectsUnknownPullRequests(t *testing.T) {
	tracker, _, _ := newRegistryTracker(t, 1)
	for _, reference := range []string{"https://github.com/acme/repo/pull/404", "feature", "acme#1"} {
		if _, err := tracker.Watch(
			context.Background(),
			WatchRequest{WorkspaceID: "ws-0", Reference: reference},
		); err == nil {
			t.Errorf("Watch(%q) must fail", reference)
		}
	}
	if len(tracker.ListTracked("ws-0")) != 0 {
		t.Fatal("a failed registration must not track anything")
	}
}

func TestTracker_RefreshBatchesTargetsByRepository(t *testing.T) {
	tracker, workspaces, repository := newRegistryTracker(t, 2)
	repository.pullRequests["acme/repo#5"] = openPullRequest("acme/repo", 5, "x")
	repository.pullRequests["acme/other#6"] = openPullRequest("acme/other", 6, "y")
	for reference, workspaceID := range map[string]string{"acme/repo#5": "ws-0", "acme/other#6": "ws-1"} {
		if _, err := tracker.Watch(
			context.Background(),
			WatchRequest{WorkspaceID: workspaceID, Reference: reference},
		); err != nil {
			t.Fatal(err)
		}
	}
	repository.queries = nil

	tracker.refreshWorkspaces(workspaces)

	byRepository := map[string]int{}
	for _, query := range repository.queries {
		byRepository[query.NameWithOwner] += len(query.Targets)
	}
	if len(repository.queries) != 2 || byRepository["acme/repo"] != 3 || byRepository["acme/other"] != 1 {
		t.Fatalf("expected one query per repository (two branches and #5, then #6), got %+v", repository.queries)
	}
}

func TestTracker_RegisteredPullRequestIsUntrackedOnceFinished(t *testing.T) {
	tracker, workspaces, repository := newRegistryTracker(t, 1)
	repository.pullRequests["acme/repo#5"] = openPullRequest("acme/repo", 5, "x")
	if _, err := tracker.Watch(context.Background(), WatchRequest{WorkspaceID: "ws-0", Reference: "5"}); err != nil {
		t.Fatal(err)
	}

	merged := openPullRequest("acme/repo", 5, "x")
	merged.State = "MERGED"
	repository.pullRequests["acme/repo#5"] = merged
	tracker.refreshWorkspaces(workspaces)

	last := repository.tracked[len(repository.tracked)-1]
	if last.PullRequest.GitHubState != "MERGED" || !slices.Equal(repository.untracked, []string{"acme/repo#5"}) {
		t.Fatalf("a merged pull request is recorded merged, then untracked; got %+v, %q", last, repository.untracked)
	}
	if len(tracker.ListTracked("ws-0")) != 0 || !repository.events[len(repository.events)-1].IsUntracked {
		t.Fatalf("untracking is reported, got %+v", repository.events)
	}
	repository.queries = nil
	tracker.refreshWorkspaces(workspaces)
	if len(repository.queries[0].Targets) != 1 {
		t.Fatalf("a merged pull request is no longer read, got %+v", repository.queries)
	}

	// Registering one already merged records it without tracking it.
	repository.untracked = nil
	if _, err := tracker.Watch(context.Background(), WatchRequest{WorkspaceID: "ws-0", Reference: "5"}); err != nil {
		t.Fatal(err)
	}
	if len(tracker.ListTracked("ws-0")) != 0 || !slices.Equal(repository.untracked, []string{"acme/repo#5"}) {
		t.Fatalf("a merged pull request is not tracked, got %q", repository.untracked)
	}
}

func TestTracker_UnwatchAndDeletedPullRequestsUntrack(t *testing.T) {
	tracker, workspaces, repository := newRegistryTracker(t, 1)
	repository.pullRequests["acme/repo#5"] = openPullRequest("acme/repo", 5, "x")
	repository.pullRequests["acme/repo#6"] = openPullRequest("acme/repo", 6, "y")
	for _, reference := range []string{"5", "6"} {
		if _, err := tracker.Watch(
			context.Background(),
			WatchRequest{WorkspaceID: "ws-0", Reference: reference},
		); err != nil {
			t.Fatal(err)
		}
	}

	if pr, err := tracker.Unwatch(context.Background(), "ws-0", "ACME/repo#5"); err != nil || pr.Number != 5 {
		t.Fatal(pr, err)
	}
	if _, err := tracker.Unwatch(context.Background(), "ws-0", "5"); err == nil {
		t.Fatal("unwatching an untracked pull request must fail")
	}
	delete(repository.pullRequests, "acme/repo#6")
	tracker.refreshWorkspaces(workspaces)

	if len(tracker.ListTracked("ws-0")) != 0 ||
		!slices.Equal(repository.untracked, []string{"acme/repo#5", "acme/repo#6"}) {
		t.Fatalf("expected #5 unwatched and the deleted #6 untracked, got %q", repository.untracked)
	}
}

func TestTracker_ProbesRegisteredPullRequestsInTheirRepository(t *testing.T) {
	tracker, _, repository := newRegistryTracker(t, 1)
	repository.pullRequests["acme/other#7"] = openPullRequest("acme/other", 7, "x")
	if _, err := tracker.Watch(
		context.Background(),
		WatchRequest{WorkspaceID: "ws-0", Reference: "acme/other#7"},
	); err != nil {
		t.Fatal(err)
	}
	now := tracker.now()
	tracker.mu.Lock()
	s, _ := tracker.subjectLocked("ws-0")
	w := tracker.watchLocked("ws-0", now)
	w.fastUntil = time.Time{}
	paths := probePaths(w, s, now)
	tracker.mu.Unlock()

	if !slices.Equal(paths, []string{"repos/acme/other/pulls/7"}) {
		t.Fatalf("probed %q", paths)
	}
}
