package pr

import (
	"yishan/apps/cli/internal/eventbus"
	"yishan/apps/cli/internal/workspace"
)

// UpdatedEvent is published to the application boundary whenever a
// tracked workspace's pull request meaningfully changes. The composition root
// subscribes and forwards it to the desktop event bus.
type UpdatedEvent struct {
	WorkspaceID           string
	WorkspaceWorktreePath string
	PullRequest           *workspace.PullRequest
}

// PublishUpdated emits the pull-request-updated frontend event.
func PublishUpdated(events *eventbus.Bus, event UpdatedEvent) {
	if events == nil {
		return
	}
	events.Publish(eventbus.Event{
		Topic: eventbus.TopicWorkspacePullRequestUpdated,
		Payload: map[string]any{
			"workspaceId":           event.WorkspaceID,
			"workspaceWorktreePath": event.WorkspaceWorktreePath,
			"pullRequest":           event.PullRequest,
		},
	})
}

// PublishAutoFix tells the frontend what became of an automatic fix.
func PublishAutoFix(events *eventbus.Bus, event AutoFixEvent) {
	if events == nil {
		return
	}
	events.Publish(eventbus.Event{
		Topic: eventbus.TopicWorkspacePullRequestAutoFix,
		Payload: map[string]any{
			"workspaceId": event.WorkspaceID,
			"pullRequest": event.PullRequest,
			"outcome":     event.Outcome,
		},
	})
}
