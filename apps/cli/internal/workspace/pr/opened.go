package pr

import (
	"yishan/apps/cli/internal/apperror"
	"yishan/apps/cli/internal/github"
	"yishan/apps/cli/internal/workspace"
)

// openedPR is a pull request an agent of a workspace opened, from its
// terminal tab or Yishan agent session.
type openedPR struct {
	key       prKey
	tabID     string
	sessionID string
}

// Opened records that an agent opened the pull request at url in a workspace,
// from its terminal tab or session, and refreshes the workspace's pull request
// now: the agent opened it from the workspace's branch, where the refresh
// finds it and records the agent as its origin, which feedback goes back to.
func (t *Tracker) Opened(workspaceID string, url string, tabID string, sessionID string) error {
	ws, ok := t.instances.Get(workspaceID)
	if !ok {
		return apperror.New(apperror.NotFound, "workspace not found")
	}
	nameWithOwner, number, ok := github.ParsePullRequestURL(url)
	if !ok {
		return apperror.New(apperror.InvalidParams, "expected a pull request URL: "+url)
	}
	key := keyOf(nameWithOwner, number)
	t.mu.Lock()
	t.opened[workspaceID] = openedPR{key: key, tabID: tabID, sessionID: sessionID}
	// A failure the first read finds is the agent's to fix, not one from
	// before the daemon started (autofix.go).
	t.autoFixes[workspaceID] = &autoFixState{key: key}
	_, isTracked := t.active[workspaceID]
	t.mu.Unlock()
	if !isTracked {
		t.EnsureTracked(ws.Path, false)
	}
	t.RefreshByPath(ws.Path)
	return nil
}

// withOriginLocked gives a pull request read from the branch its origin: the
// agent that said it opened it, or what the workspace's previous read of the
// same pull request had. t.mu must be held.
func (t *Tracker) withOriginLocked(
	workspaceID string, previous *workspace.PullRequest, pr *workspace.PullRequest,
) *workspace.PullRequest {
	if pr == nil {
		return nil
	}
	key := keyOf(pr.NameWithOwner, pr.Number)
	if opened, ok := t.opened[workspaceID]; ok && opened.key == key {
		delete(t.opened, workspaceID)
		pr.Source = workspace.PullRequestSourceAgent
		pr.OriginTabID, pr.OriginSessionID = opened.tabID, opened.sessionID
		return pr
	}
	if pr.Source == "" && previous != nil && keyOf(previous.NameWithOwner, previous.Number) == key {
		pr.Source, pr.OriginTabID, pr.OriginSessionID = previous.Source, previous.OriginTabID, previous.OriginSessionID
	}
	if pr.Source == "" {
		pr.Source = workspace.PullRequestSourceBranch
	}
	return pr
}

// isReplaced reports whether the workspace's pull request changed to another
// one, which ends the previous one: it goes to the history.
func isReplaced(previous *workspace.PullRequest, pr *workspace.PullRequest) bool {
	return previous != nil && pr != nil &&
		keyOf(previous.NameWithOwner, previous.Number) != keyOf(pr.NameWithOwner, pr.Number)
}
