package pr

import (
	"context"
	"strings"
	"sync"
	"testing"
	"time"

	"yishan/apps/cli/internal/git"
	"yishan/apps/cli/internal/github"
	"yishan/apps/cli/internal/workspace"
)

type autoFixRecorder struct {
	mu      sync.Mutex
	fixes   []AutoFix
	events  []AutoFixEvent
	enabled bool
}

func (r *autoFixRecorder) deliver(_ context.Context, fix AutoFix) (AutoFixOutcome, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.fixes = append(r.fixes, fix)
	return AutoFixSubmitted, nil
}

func (r *autoFixRecorder) record(event AutoFixEvent) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.events = append(r.events, event)
}

// outcomes waits for want events and returns their outcomes.
func (r *autoFixRecorder) outcomes(t *testing.T, want int) []AutoFixOutcome {
	t.Helper()
	deadline := time.Now().Add(2 * time.Second)
	for {
		r.mu.Lock()
		count := len(r.events)
		r.mu.Unlock()
		if count >= want || time.Now().After(deadline) {
			break
		}
		time.Sleep(5 * time.Millisecond)
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	outcomes := make([]AutoFixOutcome, 0, len(r.events))
	for _, event := range r.events {
		outcomes = append(outcomes, event.Outcome)
	}
	return outcomes
}

func newAutoFixTracker(t *testing.T) (*Tracker, workspace.Workspace, *autoFixRecorder) {
	t.Helper()
	registry, ws := openTrackedWorkspace(t)
	recorder := &autoFixRecorder{enabled: true}
	tracker := New(TrackerDeps{
		Instances: registry, Git: git.NewClient(),
		GitHub: &fakeGitHub{jobLogs: map[int64]string{7: "##[error]boom", 8: "##[error]again"}},
	})
	tracker.SetAutoFix(AutoFixDeps{
		Deliver: recorder.deliver, OnAutoFix: recorder.record,
		Enabled: func(context.Context) bool {
			recorder.mu.Lock()
			defer recorder.mu.Unlock()
			return recorder.enabled
		},
	})
	t.Cleanup(tracker.Stop)
	return tracker, ws, recorder
}

func agentPullRequest(headSHA string, state string, jobID int64) *workspace.PullRequest {
	return &workspace.PullRequest{
		Number: 5, NameWithOwner: "acme/repo", HeadSHA: headSHA, GitHubState: "OPEN",
		Source: workspace.PullRequestSourceAgent, OriginSessionID: "session-1",
		Checks: []github.PullRequestCheck{{Name: "unit", Workflow: "CI", State: state, JobID: jobID}},
	}
}

func TestAutoFix_HandsAFailureToTheAgentOnce(t *testing.T) {
	tracker, ws, recorder := newAutoFixTracker(t)

	// Read when it was opened, before its checks started; they failed before
	// the next read.
	opened := agentPullRequest("a", "", 0)
	opened.Checks = nil
	tracker.considerAutoFix(ws, opened)
	tracker.considerAutoFix(ws, agentPullRequest("a", "FAILURE", 7))
	tracker.considerAutoFix(ws, agentPullRequest("a", "FAILURE", 7))

	if got := recorder.outcomes(t, 1); len(got) != 1 || got[0] != AutoFixSubmitted {
		t.Fatalf("outcomes = %v, want one submitted", got)
	}
	recorder.mu.Lock()
	prompt := recorder.fixes[0].Prompt
	recorder.mu.Unlock()
	for _, want := range []string{"Yishan sent this by itself", "##[error]boom", "Do not skip, delete or weaken"} {
		if !strings.Contains(prompt, want) {
			t.Fatalf("prompt lacks %q:\n%s", want, prompt)
		}
	}

	// The agent's fix fails too, before a read saw it running: the user takes over.
	tracker.considerAutoFix(ws, agentPullRequest("b", "FAILURE", 8))
	if got := recorder.outcomes(t, 2); len(got) != 2 || got[1] != AutoFixGaveUp {
		t.Fatalf("outcomes = %v, want submitted then gave-up", got)
	}

	// Checks that pass start the run over.
	tracker.considerAutoFix(ws, agentPullRequest("c", "SUCCESS", 9))
	tracker.considerAutoFix(ws, agentPullRequest("d", "IN_PROGRESS", 7))
	tracker.considerAutoFix(ws, agentPullRequest("d", "FAILURE", 7))
	if got := recorder.outcomes(t, 3); len(got) != 3 || got[2] != AutoFixSubmitted {
		t.Fatalf("outcomes = %v, want a new run to submit again", got)
	}
}

func TestAutoFix_LeavesOtherFailuresToTheUser(t *testing.T) {
	tracker, ws, recorder := newAutoFixTracker(t)

	// Already failed when first read (after a restart).
	tracker.considerAutoFix(ws, agentPullRequest("a", "FAILURE", 7))
	tracker.considerAutoFix(ws, agentPullRequest("a", "FAILURE", 7))
	// A pull request the agent did not open.
	branch := agentPullRequest("b", "IN_PROGRESS", 7)
	branch.Source = workspace.PullRequestSourceBranch
	tracker.considerAutoFix(ws, branch)
	branch = agentPullRequest("b", "FAILURE", 7)
	branch.Source = workspace.PullRequestSourceBranch
	tracker.considerAutoFix(ws, branch)
	// A check outside GitHub Actions has no log to fix from.
	tracker.considerAutoFix(ws, agentPullRequest("c", "IN_PROGRESS", 0))
	tracker.considerAutoFix(ws, agentPullRequest("c", "FAILURE", 0))
	// Turned off.
	recorder.mu.Lock()
	recorder.enabled = false
	recorder.mu.Unlock()
	tracker.considerAutoFix(ws, agentPullRequest("d", "IN_PROGRESS", 7))
	tracker.considerAutoFix(ws, agentPullRequest("d", "FAILURE", 7))

	if got := recorder.outcomes(t, 1); len(got) != 0 {
		t.Fatalf("expected no automatic fix, got %v", got)
	}

	// Turned on again, the run was not used up while off.
	recorder.mu.Lock()
	recorder.enabled = true
	recorder.mu.Unlock()
	tracker.considerAutoFix(ws, agentPullRequest("e", "IN_PROGRESS", 7))
	tracker.considerAutoFix(ws, agentPullRequest("e", "FAILURE", 7))
	if got := recorder.outcomes(t, 1); len(got) != 1 || got[0] != AutoFixSubmitted {
		t.Fatalf("outcomes = %v, want one submitted", got)
	}
}

func TestAutoFix_FixesAJustOpenedPullRequestWhoseCommitFailedBefore(t *testing.T) {
	tracker, workspaces, repository := newRegistryTracker(t, 1)
	tracker.pullRequests = &fakeGitHub{jobLogs: map[int64]string{7: "##[error]boom"}}
	recorder := &autoFixRecorder{enabled: true}
	tracker.SetAutoFix(AutoFixDeps{Deliver: recorder.deliver, OnAutoFix: recorder.record})
	// The branch's commit failed for an earlier pull request.
	pr := openPullRequest("acme/repo", 8, "feature/0")
	pr.Checks = []github.PullRequestCheck{{Name: "check", Workflow: "CI", State: "FAILURE", JobID: 7}}
	repository.pullRequests["acme/repo@feature/0"] = pr

	if err := tracker.Opened(workspaces[0].ID, pr.URL, "", "session-1"); err != nil {
		t.Fatalf("Opened: %v", err)
	}

	if got := recorder.outcomes(t, 1); len(got) != 1 || got[0] != AutoFixSubmitted {
		t.Fatalf("outcomes = %v, want one submitted", got)
	}
}
