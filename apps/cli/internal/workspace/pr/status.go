package pr

import (
	"time"

	"yishan/apps/cli/internal/eventbus"
	"yishan/apps/cli/internal/github"
	"yishan/apps/cli/internal/workspace"
)

// StatusChangedEvent reports a workspace's GitHub status; Status is nil when
// its pull requests are read again.
type StatusChangedEvent struct {
	WorkspaceID string
	Status      *workspace.GitHubStatus
}

// PublishStatusChanged emits the GitHub-status-changed frontend event.
func PublishStatusChanged(bus *eventbus.Bus, event StatusChangedEvent) {
	if bus == nil {
		return
	}
	bus.Publish(eventbus.Event{
		Topic:   eventbus.TopicWorkspaceGitHubStatusChanged,
		Payload: map[string]any{"workspaceId": event.WorkspaceID, "status": event.Status},
	})
}

// Status returns why a workspace's pull requests cannot be read, or nil.
func (t *Tracker) Status(workspaceID string) *workspace.GitHubStatus {
	t.mu.Lock()
	defer t.mu.Unlock()
	if w, ok := t.watches[workspaceID]; ok {
		return statusOf(w.failure)
	}
	return nil
}

// setFailureLocked records a watch's last failure, nil after a success, and
// returns the status to publish when the visible status changed.
func setFailureLocked(w *watch, failure *github.Failure) (*workspace.GitHubStatus, bool) {
	before, after := statusOf(w.failure), statusOf(failure)
	w.failure = failure
	if before == nil && after == nil {
		return nil, false
	}
	if before != nil && after != nil && before.Kind == after.Kind && before.RetryAt == after.RetryAt {
		return nil, false
	}
	return after, true
}

// statusOf is the status a failure shows. A missing pull request is not one:
// a refresh looks it up again.
func statusOf(failure *github.Failure) *workspace.GitHubStatus {
	if failure == nil || failure.Kind == github.FailureNotFound {
		return nil
	}
	status := &workspace.GitHubStatus{Kind: string(failure.Kind), Message: failure.Message}
	if !failure.RetryAt.IsZero() {
		status.RetryAt = failure.RetryAt.UTC().Format(time.RFC3339)
	}
	return status
}

func (t *Tracker) publishStatus(workspaceID string, status *workspace.GitHubStatus, changed bool) {
	if changed && t.onStatusChanged != nil {
		t.onStatusChanged(StatusChangedEvent{WorkspaceID: workspaceID, Status: status})
	}
}
