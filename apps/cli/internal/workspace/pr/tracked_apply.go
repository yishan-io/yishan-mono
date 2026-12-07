package pr

import (
	"context"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/events"
	"yishan/apps/cli/internal/github"
	"yishan/apps/cli/internal/workspace"
)

// TrackedUpdatedEvent reports a registered pull request that was read,
// changed, or untracked (IsUntracked).
type TrackedUpdatedEvent struct {
	WorkspaceID           string
	WorkspaceWorktreePath string
	PullRequest           workspace.TrackedPullRequest
	IsUntracked           bool
}

// PublishTrackedUpdated emits the tracked-pull-request-updated frontend event.
func PublishTrackedUpdated(hub *eventbus.Hub, event TrackedUpdatedEvent) {
	if hub == nil {
		return
	}
	hub.Publish(eventbus.Event{
		Topic: eventbus.TopicWorkspaceTrackedPullRequestUpdated,
		Payload: map[string]any{
			"workspaceId":           event.WorkspaceID,
			"workspaceWorktreePath": event.WorkspaceWorktreePath,
			"trackedPullRequest":    event.PullRequest,
			"isUntracked":           event.IsUntracked,
		},
	})
}

// applyRegisteredLookup stores what a refresh read about a registered pull
// request. One that no longer exists is untracked; one merged or closed is
// recorded so, then untracked.
func (t *Tracker) applyRegisteredLookup(ws workspace.Workspace, key prKey, status github.BranchPullRequestStatus) {
	t.mu.Lock()
	registered, ok := t.registered[ws.ID][key]
	if !ok {
		t.mu.Unlock()
		return
	}
	if !status.Found {
		delete(t.registered[ws.ID], key)
		t.mu.Unlock()
		t.untrack(ws, registered.entry)
		return
	}
	bound := boundPullRequest(status)
	isChanged := prMeaningfullyChanged(&registered.entry.PullRequest, bound)
	registered.entry.PullRequest = *bound
	entry := registered.entry
	finished := isFinished(*bound)
	if finished {
		delete(t.registered[ws.ID], key)
	}
	t.mu.Unlock()
	if isChanged || finished {
		t.persistTracked(ws.ID, entry)
	}
	if finished {
		t.untrack(ws, entry)
	} else if isChanged {
		t.publishTracked(ws, entry, false)
	}
}

// untrack records that a registered pull request is no longer tracked.
func (t *Tracker) untrack(ws workspace.Workspace, entry workspace.TrackedPullRequest) {
	if t.untrackPR != nil {
		pr := entry.PullRequest
		if err := t.untrackPR(context.Background(), ws.ID, pr.NameWithOwner, pr.Number); err != nil {
			log.Warn().Err(err).Str("workspaceId", ws.ID).Msg("pr persist: failed to untrack locally")
		}
	}
	t.publishTracked(ws, entry, true)
}

// persistTracked writes a registered pull request with its source and origin.
func (t *Tracker) persistTracked(workspaceID string, entry workspace.TrackedPullRequest) {
	if t.trackPR == nil {
		return
	}
	if err := t.trackPR(context.Background(), workspaceID, entry); err != nil {
		log.Warn().Err(err).Str("workspaceId", workspaceID).Msg("pr persist: failed to track locally")
	}
}

func (t *Tracker) publishTracked(ws workspace.Workspace, entry workspace.TrackedPullRequest, isUntracked bool) {
	if t.onTrackedUpdated == nil {
		return
	}
	t.onTrackedUpdated(TrackedUpdatedEvent{
		WorkspaceID: ws.ID, WorkspaceWorktreePath: ws.Path, PullRequest: entry, IsUntracked: isUntracked,
	})
}

// registeredPullRequests returns a workspace's registered pull requests,
// except the branch's own, which branch probes cover.
func (t *Tracker) registeredPullRequestsLocked(
	workspaceID string,
	branch *workspace.PullRequest,
) []workspace.PullRequest {
	pullRequests := make([]workspace.PullRequest, 0, len(t.registered[workspaceID]))
	for key, registered := range t.registered[workspaceID] {
		if branch != nil && key == keyOf(branch.NameWithOwner, branch.Number) {
			continue
		}
		pullRequests = append(pullRequests, registered.entry.PullRequest)
	}
	return pullRequests
}
