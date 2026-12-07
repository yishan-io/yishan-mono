package pr

import (
	"context"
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

// fakeRepository answers batched branch reads from pullRequests, keyed by
// "owner/name@branch", records every query and the pull requests resolved.
type fakeRepository struct {
	mu           sync.Mutex
	pullRequests map[string]github.BranchPullRequestStatus
	queries      []github.PullRequestQuery
	resolved     []string
}

func (f *fakeRepository) read(_ context.Context, query github.PullRequestQuery) (github.PullRequestDetails, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.queries = append(f.queries, query)
	details := github.PullRequestDetails{}
	for _, target := range query.Targets {
		details.PullRequests = append(details.PullRequests, f.pullRequests[query.NameWithOwner+"@"+target.Branch])
	}
	return details, nil
}

func (f *fakeRepository) resolvedPullRequests() []string {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]string(nil), f.resolved...)
}

func openPullRequest(repository string, number int, branch string) github.BranchPullRequestStatus {
	return github.BranchPullRequestStatus{
		Found: true, Number: number, NameWithOwner: repository, State: "OPEN", HeadRefName: branch,
		URL:     "https://github.com/" + repository + "/pull/" + strconv.Itoa(number),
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
		ResolvePR: func(_ context.Context, _ string, pr *workspace.PullRequest) error {
			repository.mu.Lock()
			defer repository.mu.Unlock()
			repository.resolved = append(repository.resolved, pr.NameWithOwner+"#"+strconv.Itoa(pr.Number))
			return nil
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

func workspacePullRequest(t *testing.T, tracker *Tracker, workspaceID string) *workspace.PullRequest {
	t.Helper()
	ws, ok := tracker.instances.Get(workspaceID)
	if !ok {
		t.Fatalf("workspace %s is not open", workspaceID)
	}
	return ws.PullRequest
}

func TestTracker_OpenedRecordsTheAgentAsThePullRequestsOrigin(t *testing.T) {
	tracker, workspaces, repository := newRegistryTracker(t, 1)
	repository.pullRequests["acme/repo@feature/0"] = openPullRequest("acme/repo", 1, "feature/0")

	err := tracker.Opened("ws-0", "https://github.com/acme/repo/pull/1", "tab-1", "session-1")
	if err != nil {
		t.Fatalf("Opened: %v", err)
	}

	pr := workspacePullRequest(t, tracker, "ws-0")
	if pr == nil || pr.Number != 1 || pr.Source != workspace.PullRequestSourceAgent ||
		pr.OriginTabID != "tab-1" || pr.OriginSessionID != "session-1" {
		t.Fatalf("expected #1 with the agent as its origin, got %#v", pr)
	}
	tracker.RefreshByPath(workspaces[0].Path)
	if pr := workspacePullRequest(t, tracker, "ws-0"); pr.OriginSessionID != "session-1" {
		t.Fatalf("a later read keeps the origin, got %#v", pr)
	}
}

func TestTracker_OpenedRejectsAnythingButAPullRequestURL(t *testing.T) {
	tracker, _, _ := newRegistryTracker(t, 1)
	if err := tracker.Opened("ws-0", "42", "", ""); err == nil {
		t.Fatal("expected a pull request URL to be required")
	}
	if err := tracker.Opened("ws-9", "https://github.com/acme/repo/pull/1", "", ""); err == nil {
		t.Fatal("expected an unknown workspace to be rejected")
	}
}

func TestTracker_ANewPullRequestOnTheBranchEndsThePreviousOne(t *testing.T) {
	tracker, workspaces, repository := newRegistryTracker(t, 1)
	repository.pullRequests["acme/repo@feature/0"] = openPullRequest("acme/repo", 1, "feature/0")
	tracker.RefreshByPath(workspaces[0].Path)

	repository.mu.Lock()
	repository.pullRequests["acme/repo@feature/0"] = openPullRequest("acme/repo", 2, "feature/0")
	repository.mu.Unlock()
	tracker.RefreshByPath(workspaces[0].Path)

	if pr := workspacePullRequest(t, tracker, "ws-0"); pr == nil || pr.Number != 2 ||
		pr.Source != workspace.PullRequestSourceBranch {
		t.Fatalf("expected the branch's #2, got %#v", pr)
	}
	deadline := time.Now().Add(2 * time.Second)
	for len(repository.resolvedPullRequests()) == 0 && time.Now().Before(deadline) {
		time.Sleep(10 * time.Millisecond)
	}
	if resolved := repository.resolvedPullRequests(); len(resolved) != 1 || resolved[0] != "acme/repo#1" {
		t.Fatalf("expected #1 to go to the history, got %v", resolved)
	}
}

func TestTracker_RefreshBatchesBranchLookupsByRepository(t *testing.T) {
	tracker, workspaces, repository := newRegistryTracker(t, 2)

	tracker.refreshWorkspaces(workspaces)

	if len(repository.queries) != 1 || len(repository.queries[0].Targets) != 2 {
		t.Fatalf("expected one query for both branches, got %+v", repository.queries)
	}
}

func TestTracker_RefreshGivesEachWorkspaceItsOwnTime(t *testing.T) {
	tracker, workspaces, _ := newRegistryTracker(t, 2)
	var first context.Context
	tracker.repositoryResolver = func(ctx context.Context, root string) (string, error) {
		if first == nil {
			first = ctx
			return "", context.DeadlineExceeded // the first workspace's gh hung until its deadline
		}
		if first.Err() == nil || ctx.Err() != nil {
			t.Errorf("the second workspace shares the first one's time")
		}
		return "acme/repo", nil
	}

	tracker.refreshWorkspaces(workspaces)

	if first == nil {
		t.Fatal("expected the repositories to be resolved")
	}
}
