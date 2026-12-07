package pr

import (
	"context"
	"time"

	"yishan/apps/cli/internal/github"
	"yishan/apps/cli/internal/workspace"
)

// Probe and refresh intervals. A probe is a conditional request: a 304 costs
// no rate limit, so probes can run often; a changed probe triggers a refresh
// (one GraphQL point). Measured on 2026-12-07 (task notes): ETags change
// 1-4 seconds after a pull request is opened or a check completes, so the
// intervals bound the latency.
const (
	// scheduleTick is how often the loop looks for due probes and refreshes.
	scheduleTick = 5 * time.Second
	// noPullRequestProbeInterval waits for a pull request to be opened.
	noPullRequestProbeInterval = 60 * time.Second
	// openProbeInterval watches an open pull request for reviews, comments and
	// state changes.
	openProbeInterval = 30 * time.Second
	// checksPendingProbeInterval watches running checks.
	checksPendingProbeInterval = 10 * time.Second
	// fastProbeInterval and fastProbeWindow speed probing up after a push or
	// once tracking starts, when a pull request or CI run is about to appear.
	fastProbeInterval = 10 * time.Second
	fastProbeWindow   = 3 * time.Minute
	// fullRefreshInterval refreshes without a changed probe, catching what no
	// probed resource reflects.
	fullRefreshInterval = 10 * time.Minute
	// unavailableRetryInterval waits while gh is missing or logged out.
	unavailableRetryInterval = 5 * time.Minute
	// maxConcurrentJobs bounds the gh processes probes and refreshes run at once.
	maxConcurrentJobs = 4
	// jobTimeout bounds one probe round or refresh.
	jobTimeout = 30 * time.Second
)

// pendingCheckStates are check states that have not concluded yet.
var pendingCheckStates = map[string]bool{
	"QUEUED": true, "IN_PROGRESS": true, "PENDING": true, "WAITING": true, "REQUESTED": true, "EXPECTED": true,
}

// watch is the probe schedule of one tracked workspace.
type watch struct {
	// branch and headRepository ("owner/name") are what the last refresh
	// looked up; an empty headRepository means there is nothing to probe.
	branch         string
	headRepository string
	nextProbeAt    time.Time
	nextRefreshAt  time.Time
	fastUntil      time.Time
	// probePaths are the paths of the last probe round.
	probePaths []string
	// failure is the last probe or refresh failure, nil after a success.
	failure *github.Failure
}

// scheduleLoop runs due probes and refreshes every scheduleTick until Stop.
func (t *Tracker) scheduleLoop() {
	ticker := time.NewTicker(scheduleTick)
	defer ticker.Stop()
	for {
		select {
		case <-t.ctx.Done():
			return
		case <-ticker.C:
			t.tick(t.now())
		}
	}
}

// tick starts a job for every tracked workspace whose refresh or probe is due.
func (t *Tracker) tick(now time.Time) {
	t.mu.Lock()
	type dueJob struct {
		ws        workspace.Workspace
		isRefresh bool
	}
	due := make([]dueJob, 0)
	for id, ws := range t.active {
		w := t.watchLocked(id, now)
		switch {
		case !now.Before(w.nextRefreshAt):
			due = append(due, dueJob{ws: ws, isRefresh: true})
		case !now.Before(w.nextProbeAt):
			due = append(due, dueJob{ws: ws})
		}
	}
	t.mu.Unlock()
	for _, job := range due {
		if job.isRefresh {
			t.startJob(job.ws, t.refreshAndSchedule)
		} else {
			t.startJob(job.ws, t.probeAndSchedule)
		}
	}
}

// startJob runs run for ws in the background, at most maxConcurrentJobs at a
// time and one per workspace; a busy workspace is skipped until the next tick.
func (t *Tracker) startJob(ws workspace.Workspace, run func(workspace.Workspace)) {
	if !t.beginRefresh(ws.ID) {
		return
	}
	t.jobs.Add(1)
	go func() {
		defer t.jobs.Done()
		defer t.endRefresh(ws.ID)
		select {
		case t.jobSlots <- struct{}{}:
			defer func() { <-t.jobSlots }()
		case <-t.ctx.Done():
			return
		}
		run(ws)
	}()
}

// watchLocked returns the watch of a tracked workspace, creating one that is
// due at once. t.mu must be held.
func (t *Tracker) watchLocked(workspaceID string, now time.Time) *watch {
	w, ok := t.watches[workspaceID]
	if !ok {
		w = &watch{nextProbeAt: now, nextRefreshAt: now, fastUntil: now.Add(fastProbeWindow)}
		t.watches[workspaceID] = w
	}
	return w
}

// speedUp refreshes a tracked workspace on the next tick and probes it fast
// for a while, after a commit, push or branch switch.
func (t *Tracker) speedUp(workspaceID string) {
	now := t.now()
	t.mu.Lock()
	defer t.mu.Unlock()
	if _, ok := t.active[workspaceID]; !ok {
		return
	}
	w := t.watchLocked(workspaceID, now)
	w.fastUntil = now.Add(fastProbeWindow)
	w.nextRefreshAt = now
}

// recordLookup keeps what a refresh looked up, so probes watch the same
// branch and repository.
func (t *Tracker) recordLookup(workspaceID string, branch string, headRepository string) {
	t.mu.Lock()
	defer t.mu.Unlock()
	w := t.watchLocked(workspaceID, t.now())
	w.branch = branch
	w.headRepository = headRepository
}

// probeInterval is how long to wait before the next probe of a workspace.
func probeInterval(w *watch, pr *workspace.PullRequest, now time.Time) time.Duration {
	isFast := now.Before(w.fastUntil)
	switch {
	case pr != nil && hasPendingChecks(pr):
		return checksPendingProbeInterval
	case isFast:
		return fastProbeInterval
	case pr == nil:
		return noPullRequestProbeInterval
	default:
		return openProbeInterval
	}
}

func hasPendingChecks(pr *workspace.PullRequest) bool {
	for _, check := range pr.Checks {
		if pendingCheckStates[check.State] {
			return true
		}
	}
	return false
}

// jobContext bounds one probe round or refresh and ends with the tracker.
func (t *Tracker) jobContext() (context.Context, context.CancelFunc) {
	return context.WithTimeout(t.ctx, jobTimeout)
}
