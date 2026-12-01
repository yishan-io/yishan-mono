package watchers

import "yishan/apps/cli/internal/events"

// eventSink publishes watcher events to the frontend event hub.
type eventSink struct {
	events *eventbus.Hub
}

// NewEventSink returns a Sink that publishes file and git changes to events.
func NewEventSink(events *eventbus.Hub) Sink {
	return eventSink{events: events}
}

func (s eventSink) PublishWorkspaceFilesChanged(event FilesChangedEvent) {
	if s.events == nil {
		return
	}
	s.events.Publish(eventbus.Event{
		Topic: eventbus.TopicWorkspaceFilesChanged,
		Payload: map[string]any{
			"workspaceId":           event.WorkspaceID,
			"workspaceWorktreePath": event.WorktreePath,
			"changedRelativePaths":  event.ChangedRelativePaths,
		},
	})
}

func (s eventSink) PublishGitChanged(event GitChangedEvent) {
	if s.events == nil {
		return
	}
	payload := map[string]any{
		"workspaceId":           event.WorkspaceID,
		"workspaceWorktreePath": event.WorktreePath,
		"affectsBranch":         event.AffectsBranch,
	}
	if event.CurrentBranch != "" {
		payload["currentBranch"] = event.CurrentBranch
	}
	s.events.Publish(eventbus.Event{
		Topic:   eventbus.TopicGitChanged,
		Payload: payload,
	})
}
