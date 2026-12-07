package pr

import (
	"net/url"
	"slices"
	"strconv"
	"strings"
	"time"

	"yishan/apps/cli/internal/github"
	"yishan/apps/cli/internal/workspace"
)

// probePaths lists the REST resources whose ETags change when something the
// PR panel shows changes. Paths use gh's {owner}/{repo} placeholders, the
// repository the lookup reads from. Without a pull request the probe waits
// for one to be opened from the branch; with one it watches the pull request
// (title, state, head commit, comments, reviews) and, while checks may still
// change, its head commit's check runs and commit statuses.
func probePaths(w *watch, pr *workspace.PullRequest, now time.Time) []string {
	if w.branch == "" || w.headRepository == "" {
		return nil
	}
	if pr == nil {
		owner, _, _ := strings.Cut(w.headRepository, "/")
		query := url.Values{"head": {owner + ":" + w.branch}, "state": {"all"}, "per_page": {"1"}}
		return []string{"repos/{owner}/{repo}/pulls?" + query.Encode()}
	}
	paths := []string{"repos/{owner}/{repo}/pulls/" + strconv.Itoa(pr.Number)}
	if pr.HeadSHA != "" && (hasPendingChecks(pr) || now.Before(w.fastUntil)) {
		commit := "repos/{owner}/{repo}/commits/" + pr.HeadSHA
		paths = append(paths, commit+"/check-runs", commit+"/status")
	}
	return paths
}

// probeAndSchedule probes a workspace's resources and refreshes it when any
// of them changed; otherwise it schedules the next probe.
func (t *Tracker) probeAndSchedule(ws workspace.Workspace) {
	now := t.now()
	t.mu.Lock()
	w := t.watchLocked(ws.ID, now)
	paths := probePaths(w, t.active[ws.ID].PullRequest, now)
	stale := t.replaceProbePathsLocked(w, paths)
	t.mu.Unlock()
	for _, path := range stale {
		t.pullRequests.ForgetProbe(ws.Path, path)
	}

	isChanged, err := t.probeAll(ws.Path, paths)
	if err != nil {
		t.scheduleAfterFailure(ws.ID, err, false)
		return
	}
	if isChanged {
		t.refreshAndSchedule(ws)
		return
	}
	t.scheduleNextProbe(ws.ID)
}

// probeAll probes every path, stopping at the first change or failure.
func (t *Tracker) probeAll(root string, paths []string) (bool, error) {
	ctx, cancel := t.jobContext()
	defer cancel()
	for _, path := range paths {
		result, err := t.pullRequests.Probe(ctx, root, path)
		if err != nil {
			return false, err
		}
		if result.IsChanged {
			return true, nil
		}
	}
	return false, nil
}

// replaceProbePathsLocked records the paths of this probe round and returns
// the ones no longer probed, whose ETags can be forgotten. t.mu must be held.
func (t *Tracker) replaceProbePathsLocked(w *watch, paths []string) []string {
	stale := make([]string, 0)
	for _, path := range w.probePaths {
		if !slices.Contains(paths, path) {
			stale = append(stale, path)
		}
	}
	w.probePaths = paths
	return stale
}

// refreshAndSchedule refreshes a workspace and schedules its next probe and
// full refresh from the result.
func (t *Tracker) refreshAndSchedule(ws workspace.Workspace) {
	if err := t.refreshWorkspace(ws); err != nil {
		t.scheduleAfterFailure(ws.ID, err, true)
		return
	}
	now := t.now()
	t.mu.Lock()
	defer t.mu.Unlock()
	if _, ok := t.active[ws.ID]; !ok {
		delete(t.watches, ws.ID) // the refresh ended tracking
		return
	}
	w := t.watchLocked(ws.ID, now)
	w.failure = nil
	w.nextRefreshAt = now.Add(fullRefreshInterval)
	w.nextProbeAt = now.Add(probeInterval(w, t.active[ws.ID].PullRequest, now))
}

// scheduleNextProbe schedules the next probe after an unchanged round.
func (t *Tracker) scheduleNextProbe(workspaceID string) {
	now := t.now()
	t.mu.Lock()
	defer t.mu.Unlock()
	ws, ok := t.active[workspaceID]
	if !ok {
		return
	}
	w := t.watchLocked(workspaceID, now)
	w.failure = nil
	w.nextProbeAt = now.Add(probeInterval(w, ws.PullRequest, now))
}

// scheduleAfterFailure keeps the failure and waits before trying again: until
// the rate limit resets, a while when gh is missing or logged out, or one
// probe interval otherwise. A probed resource that disappeared (a deleted pull
// request, a renamed repository) is looked up again by a refresh at once.
func (t *Tracker) scheduleAfterFailure(workspaceID string, err error, isRefresh bool) {
	failure := github.ClassifyFailure(err)
	now := t.now()
	t.mu.Lock()
	defer t.mu.Unlock()
	ws, ok := t.active[workspaceID]
	if !ok {
		return
	}
	w := t.watchLocked(workspaceID, now)
	w.failure = failure
	retryAt := now.Add(probeInterval(w, ws.PullRequest, now))
	switch failure.Kind {
	case github.FailureRateLimited:
		retryAt = laterOf(failure.RetryAt, retryAt)
	case github.FailureGHNotInstalled, github.FailureNotLoggedIn:
		retryAt = now.Add(unavailableRetryInterval)
	case github.FailureNotFound:
		if !isRefresh {
			w.nextRefreshAt = now
			w.nextProbeAt = retryAt
			return
		}
	}
	w.nextProbeAt = retryAt
	if isRefresh {
		w.nextRefreshAt = retryAt
	} else {
		w.nextRefreshAt = laterOf(w.nextRefreshAt, retryAt)
	}
}

func laterOf(a time.Time, b time.Time) time.Time {
	if a.After(b) {
		return a
	}
	return b
}
