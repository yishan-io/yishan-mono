package pr

import (
	"context"
	"errors"
	"slices"
	"strconv"
	"sync"
	"testing"
	"time"

	"yishan/apps/cli/internal/git"
	"yishan/apps/cli/internal/github"
	"yishan/apps/cli/internal/workspace"
)

// fakeGitHub answers probes: a path in changed reports a change, err fails
// every probe.
type fakeGitHub struct {
	mu        sync.Mutex
	changed   map[string]bool
	err       error
	probed    []string
	forgotten []string
	// feedbackReads are "root owner/name#number" of each feedback read.
	feedbackReads []string
	// feedback is what feedback reads return, with the repository and number
	// read; jobLogs are the logs by job id.
	feedback github.PullRequestFeedback
	jobLogs  map[int64]string
	// jobLogReads are the job ids of each log read.
	jobLogReads []int64
}

func (f *fakeGitHub) PullRequestDetails(context.Context, github.PullRequestQuery) (github.PullRequestDetails, error) {
	panic("the tests resolve details through detailsResolver")
}

func (f *fakeGitHub) RepositoryNameWithOwner(context.Context, string) (string, error) {
	panic("the tests resolve repositories through repositoryResolver")
}

func (f *fakeGitHub) Probe(_ context.Context, _ string, path string) (github.ProbeResult, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.probed = append(f.probed, path)
	if f.err != nil {
		return github.ProbeResult{}, f.err
	}
	return github.ProbeResult{IsChanged: f.changed[path]}, nil
}

func (f *fakeGitHub) PullRequestFeedback(
	_ context.Context, root string, nameWithOwner string, number int,
) (github.PullRequestFeedback, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.feedbackReads = append(f.feedbackReads, root+" "+nameWithOwner+"#"+strconv.Itoa(number))
	feedback := f.feedback
	feedback.NameWithOwner, feedback.Number = nameWithOwner, number
	feedback.FailedChecks = slices.Clone(feedback.FailedChecks)
	return feedback, f.err
}

func (f *fakeGitHub) JobLog(_ context.Context, _ string, _ string, jobID int64) (string, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.jobLogReads = append(f.jobLogReads, jobID)
	if jobID == 0 || f.jobLogs[jobID] == "" {
		return "", errors.New("log expired")
	}
	return f.jobLogs[jobID], nil
}

func (f *fakeGitHub) ForgetProbe(_ string, path string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.forgotten = append(f.forgotten, path)
}

// scheduleFixture is a tracked workspace on feature/test with a fake GitHub,
// a fixed clock and a detail lookup that returns pr (nil for none).
type scheduleFixture struct {
	tracker *Tracker
	github  *fakeGitHub
	ws      workspace.Workspace
	now     time.Time
	pr      *github.BranchPullRequestStatus
	lookups int
}

func newScheduleFixture(t *testing.T) *scheduleFixture {
	t.Helper()
	registry, ws := openTrackedWorkspace(t)
	fixture := &scheduleFixture{github: &fakeGitHub{changed: map[string]bool{}}, ws: ws,
		now: time.Date(2026, 12, 7, 10, 0, 0, 0, time.UTC)}
	tracker := New(TrackerDeps{Instances: registry, Git: git.NewClient(), GitHub: fixture.github})
	t.Cleanup(tracker.Stop)
	tracker.now = func() time.Time { return fixture.now }
	stubPushTarget(tracker)
	tracker.branchResolver = func(context.Context, string) (string, error) { return "feature/test", nil }
	stubDetails(tracker, func(context.Context, string, string, string) (github.BranchPullRequestStatus, error) {
		fixture.lookups++
		if fixture.pr == nil {
			return github.BranchPullRequestStatus{Branch: "feature/test"}, nil
		}
		return *fixture.pr, nil
	})
	tracker.active[ws.ID] = ws
	fixture.tracker = tracker
	return fixture
}

func (f *scheduleFixture) watch() watch {
	f.tracker.mu.Lock()
	defer f.tracker.mu.Unlock()
	return *f.tracker.watches[f.ws.ID]
}

func (f *scheduleFixture) openPullRequest(checkState string) {
	f.pr = &github.BranchPullRequestStatus{
		Found: true, Number: 42, URL: "https://github.com/acme/repo/pull/42", State: "OPEN",
		HeadRefName: "feature/test", HeadSHA: "abc",
		Checks: []github.PullRequestCheck{{Name: "test", State: checkState}},
	}
}

func (f *scheduleFixture) probeRound() []string {
	f.github.mu.Lock()
	f.github.probed = nil
	f.github.mu.Unlock()
	f.tracker.probeAndSchedule(f.ws)
	f.github.mu.Lock()
	defer f.github.mu.Unlock()
	return slices.Clone(f.github.probed)
}

func TestSchedule_WithoutPullRequestProbesForOneFromTheBranch(t *testing.T) {
	fixture := newScheduleFixture(t)
	fixture.tracker.refreshAndSchedule(fixture.ws)

	w := fixture.watch()
	if w.nextProbeAt != fixture.now.Add(fastProbeInterval) || w.nextRefreshAt != fixture.now.Add(fullRefreshInterval) {
		t.Fatalf("a new watch probes fast and refreshes in full later, got %+v", w)
	}
	want := []string{"repos/{owner}/{repo}/pulls?head=acme%3Afeature%2Ftest&per_page=1&state=all"}
	if got := fixture.probeRound(); !slices.Equal(got, want) {
		t.Fatalf("probed %q, want %q", got, want)
	}

	fixture.now = fixture.now.Add(fastProbeWindow)
	fixture.probeRound()
	if w := fixture.watch(); w.nextProbeAt != fixture.now.Add(noPullRequestProbeInterval) {
		t.Fatalf("after the fast window a branch without a pull request is probed slowly, got %+v", w)
	}
}

func TestSchedule_OpenPullRequestWatchesChecksWhileTheyRun(t *testing.T) {
	fixture := newScheduleFixture(t)
	fixture.openPullRequest("IN_PROGRESS")
	fixture.tracker.refreshAndSchedule(fixture.ws)
	fixture.now = fixture.now.Add(fastProbeWindow) // past the first fast window

	want := []string{
		"repos/{owner}/{repo}/pulls/42",
		"repos/{owner}/{repo}/commits/abc/check-runs",
		"repos/{owner}/{repo}/commits/abc/status",
	}
	if got := fixture.probeRound(); !slices.Equal(got, want) {
		t.Fatalf("probed %q, want %q", got, want)
	}
	if w := fixture.watch(); w.nextProbeAt != fixture.now.Add(checksPendingProbeInterval) {
		t.Fatalf("running checks are probed fast, got %+v", w)
	}

	fixture.openPullRequest("SUCCESS")
	fixture.github.changed["repos/{owner}/{repo}/commits/abc/check-runs"] = true
	fixture.probeRound()
	fixture.github.changed = map[string]bool{}
	if got := fixture.probeRound(); !slices.Equal(got, want[:1]) {
		t.Fatalf("concluded checks are no longer probed, got %q", got)
	}
	if w := fixture.watch(); w.nextProbeAt != fixture.now.Add(openProbeInterval) {
		t.Fatalf("an open pull request is probed at the open interval, got %+v", w)
	}
	if !slices.Contains(fixture.github.forgotten, want[1]) {
		t.Fatalf("paths no longer probed are forgotten, got %q", fixture.github.forgotten)
	}
}

func TestSchedule_RefreshesOnlyWhenAProbeChanged(t *testing.T) {
	fixture := newScheduleFixture(t)
	fixture.openPullRequest("SUCCESS")
	fixture.tracker.refreshAndSchedule(fixture.ws)

	fixture.probeRound()
	if fixture.lookups != 1 {
		t.Fatalf("an unchanged probe must not refresh, got %d lookups", fixture.lookups)
	}
	fixture.github.changed["repos/{owner}/{repo}/pulls/42"] = true
	fixture.pr.Title = "Retitled"
	fixture.probeRound()
	if fixture.lookups != 2 {
		t.Fatalf("a changed probe must refresh, got %d lookups", fixture.lookups)
	}
	if updated, _ := fixture.tracker.instances.Get(fixture.ws.ID); updated.PullRequest.Title != "Retitled" {
		t.Fatalf("the refresh must bind the new state, got %+v", updated.PullRequest)
	}
}

func TestSchedule_BacksOffOnFailures(t *testing.T) {
	retryAt := time.Date(2026, 12, 7, 10, 30, 0, 0, time.UTC)
	for _, test := range []struct {
		name          string
		failure       *github.Failure
		wantProbeAt   time.Duration
		wantRefreshAt time.Duration
	}{
		{"logged out", &github.Failure{Kind: github.FailureNotLoggedIn},
			unavailableRetryInterval, fullRefreshInterval},
		{"rate limited", &github.Failure{Kind: github.FailureRateLimited, RetryAt: retryAt},
			30 * time.Minute, 30 * time.Minute},
		{"pull request gone", &github.Failure{Kind: github.FailureNotFound}, fastProbeInterval, 0},
	} {
		t.Run(test.name, func(t *testing.T) {
			fixture := newScheduleFixture(t)
			fixture.openPullRequest("SUCCESS")
			fixture.tracker.refreshAndSchedule(fixture.ws)
			fixture.github.err = test.failure
			fixture.probeRound()

			w := fixture.watch()
			if w.failure == nil || w.failure.Kind != test.failure.Kind {
				t.Fatalf("the failure must be kept, got %+v", w.failure)
			}
			if w.nextProbeAt != fixture.now.Add(test.wantProbeAt) ||
				w.nextRefreshAt != fixture.now.Add(test.wantRefreshAt) {
				t.Fatalf("next probe %v, refresh %v; want +%v, +%v",
					w.nextProbeAt, w.nextRefreshAt, test.wantProbeAt, test.wantRefreshAt)
			}
		})
	}
}

func TestSchedule_FailedRefreshRetriesAfterBackoff(t *testing.T) {
	fixture := newScheduleFixture(t)
	stubDetails(fixture.tracker, func(
		context.Context, string, string, string,
	) (github.BranchPullRequestStatus, error) {
		return github.BranchPullRequestStatus{}, &github.Failure{Kind: github.FailureGHNotInstalled}
	})
	fixture.tracker.refreshAndSchedule(fixture.ws)

	w := fixture.watch()
	want := fixture.now.Add(unavailableRetryInterval)
	if w.failure == nil || w.nextProbeAt != want || w.nextRefreshAt != want {
		t.Fatalf("a missing gh waits before both probing and refreshing, got %+v", w)
	}
}

func TestSchedule_DefaultBranchIsNotProbed(t *testing.T) {
	fixture := newScheduleFixture(t)
	fixture.tracker.branchResolver = func(context.Context, string) (string, error) { return "main", nil }
	fixture.tracker.refreshAndSchedule(fixture.ws)

	if got := fixture.probeRound(); len(got) != 0 || fixture.lookups != 0 {
		t.Fatalf("the default branch has nothing to probe, probed %q with %d lookups", got, fixture.lookups)
	}
}

func TestSchedule_TickRunsDueJobsAndGitChangesRefreshSoon(t *testing.T) {
	fixture := newScheduleFixture(t)
	fixture.tracker.tick(fixture.now)
	fixture.tracker.jobs.Wait()
	if fixture.lookups != 1 {
		t.Fatalf("a new watch refreshes on the first tick, got %d lookups", fixture.lookups)
	}

	fixture.tracker.tick(fixture.now)
	fixture.tracker.jobs.Wait()
	if fixture.lookups != 1 || len(fixture.github.probed) != 0 {
		t.Fatalf("nothing is due right after a refresh, got %d lookups, probes %q",
			fixture.lookups, fixture.github.probed)
	}

	fixture.tracker.NotifyGitChanged(fixture.ws.Path)
	fixture.tracker.tick(fixture.now)
	fixture.tracker.jobs.Wait()
	if fixture.lookups != 2 {
		t.Fatalf("a git change refreshes on the next tick, got %d lookups", fixture.lookups)
	}

	fixture.probeRound()
	fixture.tracker.StopTracking(fixture.ws.ID)
	if len(fixture.github.forgotten) != 1 {
		t.Fatalf("untracking forgets the probed paths, got %q", fixture.github.forgotten)
	}
}
