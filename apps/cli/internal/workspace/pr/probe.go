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
// PR panel shows changes. Without a branch pull request the probe waits for
// one to be opened from the branch ({owner}/{repo} is the repository the
// branch lookup reads); each pull request is watched itself (title, state,
// head commit, comments, reviews) and, while its checks may still change,
// through its head commit's check runs and commit statuses.
func probePaths(w *watch, s subject, now time.Time) []string {
	paths := make([]string, 0, 3*(len(s.registered)+1))
	switch {
	case s.branch != nil:
		paths = append(paths, pullRequestPaths(w, "{owner}/{repo}", s.branch, now)...)
	case w.branch != "" && w.headRepository != "":
		owner, _, _ := strings.Cut(w.headRepository, "/")
		query := url.Values{"head": {owner + ":" + w.branch}, "state": {"all"}, "per_page": {"1"}}
		paths = append(paths, "repos/{owner}/{repo}/pulls?"+query.Encode())
	}
	for index := range s.registered {
		pr := &s.registered[index]
		paths = append(paths, pullRequestPaths(w, pr.NameWithOwner, pr, now)...)
	}
	return paths
}

func pullRequestPaths(w *watch, repository string, pr *workspace.PullRequest, now time.Time) []string {
	paths := []string{"repos/" + repository + "/pulls/" + strconv.Itoa(pr.Number)}
	if pr.HeadSHA != "" && (hasPendingChecks(pr) || now.Before(w.fastUntil)) {
		commit := "repos/" + repository + "/commits/" + pr.HeadSHA
		paths = append(paths, commit+"/check-runs", commit+"/status")
	}
	return paths
}

// probeAndSchedule probes a workspace's resources and refreshes it when any
// of them changed; otherwise it schedules the next probe.
func (t *Tracker) probeAndSchedule(ws workspace.Workspace) {
	now := t.now()
	t.mu.Lock()
	s, ok := t.subjectLocked(ws.ID)
	if !ok {
		t.mu.Unlock()
		return
	}
	w := t.watchLocked(ws.ID, now)
	paths := probePaths(w, s, now)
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
		t.refreshWorkspaces([]workspace.Workspace{ws})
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

// refreshAndSchedule refreshes one workspace now.
func (t *Tracker) refreshAndSchedule(ws workspace.Workspace) {
	t.refreshWorkspaces([]workspace.Workspace{ws})
}

// scheduleAfterRefresh schedules a workspace's next probe and full refresh
// from what its refresh found.
func (t *Tracker) scheduleAfterRefresh(plan *refreshPlan) {
	if plan.err != nil {
		t.scheduleAfterFailure(plan.ws.ID, plan.err, true)
		return
	}
	now := t.now()
	t.mu.Lock()
	s, ok := t.subjectLocked(plan.ws.ID)
	if !ok {
		delete(t.watches, plan.ws.ID) // the refresh ended tracking
		t.mu.Unlock()
		return
	}
	w := t.watchLocked(plan.ws.ID, now)
	status, changed := setFailureLocked(w, nil)
	w.nextRefreshAt = now.Add(fullRefreshInterval)
	w.nextProbeAt = now.Add(probeInterval(w, s, now))
	t.mu.Unlock()
	t.publishStatus(plan.ws.ID, status, changed)
}

// scheduleNextProbe schedules the next probe after an unchanged round.
func (t *Tracker) scheduleNextProbe(workspaceID string) {
	now := t.now()
	t.mu.Lock()
	s, ok := t.subjectLocked(workspaceID)
	if !ok {
		t.mu.Unlock()
		return
	}
	w := t.watchLocked(workspaceID, now)
	status, changed := setFailureLocked(w, nil)
	w.nextProbeAt = now.Add(probeInterval(w, s, now))
	t.mu.Unlock()
	t.publishStatus(workspaceID, status, changed)
}

// scheduleAfterFailure keeps the failure and waits before trying again: until
// the rate limit resets, a while when gh is missing or logged out, or one
// probe interval otherwise. A probed resource that disappeared (a deleted pull
// request, a renamed repository) is looked up again by a refresh at once.
func (t *Tracker) scheduleAfterFailure(workspaceID string, err error, isRefresh bool) {
	failure := github.ClassifyFailure(err)
	t.mu.Lock()
	ok, status, changed := t.retryAfterFailureLocked(workspaceID, failure, isRefresh)
	t.mu.Unlock()
	if ok {
		t.publishStatus(workspaceID, status, changed)
	}
}

// retryAfterFailureLocked records a failure on a subject's watch and
// schedules its retry; ok is false when the workspace is no longer tracked.
func (t *Tracker) retryAfterFailureLocked(
	workspaceID string, failure *github.Failure, isRefresh bool,
) (bool, *workspace.GitHubStatus, bool) {
	now := t.now()
	s, ok := t.subjectLocked(workspaceID)
	if !ok {
		return false, nil, false
	}
	w := t.watchLocked(workspaceID, now)
	status, changed := setFailureLocked(w, failure)
	retryAt := now.Add(probeInterval(w, s, now))
	switch failure.Kind {
	case github.FailureRateLimited:
		retryAt = laterOf(failure.RetryAt, retryAt)
	case github.FailureGHNotInstalled, github.FailureNotLoggedIn:
		retryAt = now.Add(unavailableRetryInterval)
	case github.FailureNotFound:
		if !isRefresh {
			w.nextRefreshAt = now
			w.nextProbeAt = retryAt
			return true, status, changed
		}
	}
	w.nextProbeAt = retryAt
	if isRefresh {
		w.nextRefreshAt = retryAt
	} else {
		w.nextRefreshAt = laterOf(w.nextRefreshAt, retryAt)
	}
	return true, status, changed
}

func laterOf(a time.Time, b time.Time) time.Time {
	if a.After(b) {
		return a
	}
	return b
}
