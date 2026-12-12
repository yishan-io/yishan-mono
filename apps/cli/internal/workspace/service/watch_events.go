package service

import (
	"yishan/apps/cli/internal/eventbus"
	"yishan/apps/cli/internal/files/watch"
)

// WatchEventSink publishes workspace watcher events to the frontend event bus.
type WatchEventSink struct {
	events *eventbus.Bus
}

// NewWatchEventSink returns a sink that publishes workspace file and Git
// changes to events. The watch root ID is the workspace ID.
func NewWatchEventSink(events *eventbus.Bus) WatchEventSink {
	return WatchEventSink{events: events}
}

// FilesChanged publishes workspace.files.changed.
func (s WatchEventSink) FilesChanged(event watch.FilesChanged) {
	if s.events == nil {
		return
	}
	s.events.Publish(eventbus.Event{
		Topic: eventbus.TopicWorkspaceFilesChanged,
		Payload: map[string]any{
			"workspaceId":           event.ID,
			"workspaceWorktreePath": event.Root,
			"changedRelativePaths":  event.Paths,
		},
	})
}

// GitChanged publishes git.changed.
func (s WatchEventSink) GitChanged(event watch.GitChanged) {
	if s.events == nil {
		return
	}
	payload := map[string]any{
		"workspaceId":           event.ID,
		"workspaceWorktreePath": event.Root,
		"affectsBranch":         event.AffectsBranch,
	}
	if event.Branch != "" {
		payload["currentBranch"] = event.Branch
	}
	s.events.Publish(eventbus.Event{Topic: eventbus.TopicGitChanged, Payload: payload})
}
