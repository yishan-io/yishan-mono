package pr

import (
	"yishan/apps/cli/internal/events"
	"yishan/apps/cli/internal/workspace"
)

// UpdatedEvent is published to the application boundary whenever a
// tracked workspace's pull request meaningfully changes. The composition root
// subscribes and forwards it to the desktop event hub.
type UpdatedEvent struct {
	WorkspaceID           string
	WorkspaceWorktreePath string
	PullRequest           *workspace.PullRequest
}

// PublishUpdated emits the pull-request-updated frontend event.
func PublishUpdated(events *eventbus.Hub, event UpdatedEvent) {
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
