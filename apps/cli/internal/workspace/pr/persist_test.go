package pr

import (
	"context"
	"sync"
	"testing"

	"yishan/apps/cli/internal/git"
	"yishan/apps/cli/internal/workspace"
)

// The frontend reads the history from storage when it hears of an update, so
// the update comes after the pull request is stored.
func TestUpdatesArePublishedAfterThePullRequestIsStored(t *testing.T) {
	registry, ws := openTrackedWorkspace(t)
	var mu sync.Mutex
	var steps []string
	step := func(name string) {
		mu.Lock()
		defer mu.Unlock()
		steps = append(steps, name)
	}
	tracker := New(TrackerDeps{
		Instances: registry, Git: git.NewClient(),
		PersistPR: func(_ context.Context, _ string, pr *workspace.PullRequest) error {
			step("persist " + pr.Status)
			return nil
		},
		ResolvePR: func(context.Context, string, *workspace.PullRequest) error {
			step("resolve")
			return nil
		},
		OnPullRequestUpdated: func(event UpdatedEvent) {
			if event.PullRequest == nil {
				step("publish none")
				return
			}
			step("publish " + event.PullRequest.Status)
		},
	})
	t.Cleanup(tracker.Stop)
	tracker.mu.Lock()
	tracker.active[ws.ID] = ws
	tracker.mu.Unlock()
	pr := func(status string) *workspace.PullRequest {
		return &workspace.PullRequest{Number: 9, NameWithOwner: "acme/repo", Status: status, GitHubState: "OPEN"}
	}

	tracker.setRefreshedWorkspacePullRequest(ws, pr("open"), true)
	tracker.setRefreshedWorkspacePullRequest(ws, pr("closed"), true)
	tracker.setRefreshedWorkspacePullRequest(ws, nil, true)

	want := []string{"persist open", "publish open", "persist closed", "publish closed", "resolve", "publish none"}
	mu.Lock()
	defer mu.Unlock()
	if len(steps) != len(want) {
		t.Fatalf("steps = %v, want %v", steps, want)
	}
	for index := range want {
		if steps[index] != want[index] {
			t.Fatalf("steps = %v, want %v", steps, want)
		}
	}
}
