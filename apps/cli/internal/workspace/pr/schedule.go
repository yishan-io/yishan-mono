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

// subject is what the scheduler watches in one workspace: the pull request
// of its branch (when branch tracking is on) and its open registered ones.
type subject struct {
	ws         workspace.Workspace
	branch     *workspace.PullRequest
	registered []workspace.PullRequest
}

func (s subject) hasPullRequest() bool {
	return s.branch != nil || len(s.registered) > 0
}

func (s subject) hasPendingChecks() bool {
	if s.branch != nil && hasPendingChecks(s.branch) {
		return true
	}
	for index := range s.registered {
		if hasPendingChecks(&s.registered[index]) {
			return true
		}
	}
	return false
}

// subjectLocked returns what the scheduler watches in a workspace, ok=false
// when it watches nothing there. t.mu must be held.
func (t *Tracker) subjectLocked(workspaceID string) (subject, bool) {
	if ws, ok := t.active[workspaceID]; ok {
		return subject{ws: ws, branch: ws.PullRequest,
			registered: t.registeredPullRequestsLocked(workspaceID, ws.PullRequest)}, true
	}
	if len(t.registered[workspaceID]) == 0 {
		return subject{}, false
	}
	ws, ok := t.instances.Get(workspaceID)
	if !ok {
		return subject{}, false
	}
	return subject{ws: ws, registered: t.registeredPullRequestsLocked(workspaceID, nil)}, true
}

// scheduledIDsLocked lists the workspaces the scheduler watches. t.mu must
// be held.
func (t *Tracker) scheduledIDsLocked() []string {
	ids := make([]string, 0, len(t.active)+len(t.registered))
	for id := range t.active {
		ids = append(ids, id)
	}
	for id, registered := range t.registered {
		if _, ok := t.active[id]; !ok && len(registered) > 0 {
			ids = append(ids, id)
		}
	}
	return ids
}

// tick refreshes every workspace whose refresh is due, together so their
// pull requests share queries, and probes every one whose probe is due.
func (t *Tracker) tick(now time.Time) {
	refreshes := make([]workspace.Workspace, 0)
	probes := make([]workspace.Workspace, 0)
	t.mu.Lock()
	for _, id := range t.scheduledIDsLocked() {
		s, ok := t.subjectLocked(id)
		if !ok {
			continue
		}
		w := t.watchLocked(id, now)
		switch {
		case !now.Before(w.nextRefreshAt):
			refreshes = append(refreshes, s.ws)
		case !now.Before(w.nextProbeAt):
			probes = append(probes, s.ws)
		}
	}
	t.mu.Unlock()
	if len(refreshes) > 0 {
		t.startJob(refreshes, t.refreshWorkspaces)
	}
	for _, ws := range probes {
		t.startJob([]workspace.Workspace{ws}, func(workspaces []workspace.Workspace) {
			t.probeAndSchedule(workspaces[0])
		})
	}
}

// startJob runs run in the background for the workspaces not already busy,
// at most maxConcurrentJobs jobs at a time; a busy workspace waits for the
// next tick.
func (t *Tracker) startJob(workspaces []workspace.Workspace, run func([]workspace.Workspace)) {
	idle := make([]workspace.Workspace, 0, len(workspaces))
	for _, ws := range workspaces {
		if t.beginRefresh(ws.ID) {
			idle = append(idle, ws)
		}
	}
	if len(idle) == 0 {
		return
	}
	t.jobs.Add(1)
	go func() {
		defer t.jobs.Done()
		defer func() {
			for _, ws := range idle {
				t.endRefresh(ws.ID)
			}
		}()
		select {
		case t.jobSlots <- struct{}{}:
			defer func() { <-t.jobSlots }()
		case <-t.ctx.Done():
			return
		}
		run(idle)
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

// speedUp refreshes a watched workspace on the next tick and probes it fast
// for a while, after a commit, push or branch switch or a registration.
func (t *Tracker) speedUp(workspaceID string) {
	now := t.now()
	t.mu.Lock()
	defer t.mu.Unlock()
	if _, ok := t.subjectLocked(workspaceID); !ok {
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
func probeInterval(w *watch, s subject, now time.Time) time.Duration {
	switch {
	case s.hasPendingChecks():
		return checksPendingProbeInterval
	case now.Before(w.fastUntil):
		return fastProbeInterval
	case !s.hasPullRequest():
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
