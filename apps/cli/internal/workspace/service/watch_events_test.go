package service

import (
	"testing"
	eventbus "yishan/apps/cli/internal/events"
	"yishan/apps/cli/internal/files/watch"
)

func TestWatchEventSink_PublishesWorkspaceFilesChangedPayload(t *testing.T) {
	hub := eventbus.NewHub()
	sink := NewWatchEventSink(hub)
	subscriptionID, events := hub.Subscribe()
	defer hub.Unsubscribe(subscriptionID)

	sink.FilesChanged(watch.FilesChanged{ID: "ws-1", Root: "/tmp/ws-1", Paths: []string{"a.txt", "b/c.txt"}})

	event := receiveTopic(t, events, "workspace.files.changed")
	payload, ok := event.Payload.(map[string]any)
	if !ok {
		t.Fatalf("payload type = %T, want map[string]any", event.Payload)
	}
	if payload["workspaceId"] != "ws-1" || payload["workspaceWorktreePath"] != "/tmp/ws-1" {
		t.Fatalf("unexpected payload: %#v", payload)
	}
	paths, ok := payload["changedRelativePaths"].([]string)
	if !ok || len(paths) != 2 || paths[0] != "a.txt" || paths[1] != "b/c.txt" {
		t.Fatalf("unexpected changed paths: %#v", payload["changedRelativePaths"])
	}
}

func TestWatchEventSink_PublishesGitChangedPayload(t *testing.T) {
	hub := eventbus.NewHub()
	sink := NewWatchEventSink(hub)
	subscriptionID, events := hub.Subscribe()
	defer hub.Unsubscribe(subscriptionID)

	sink.GitChanged(watch.GitChanged{ID: "ws-1", Root: "/tmp/ws-1", AffectsBranch: true, Branch: "feature-a"})

	event := receiveTopic(t, events, "git.changed")
	payload, ok := event.Payload.(map[string]any)
	if !ok {
		t.Fatalf("payload type = %T, want map[string]any", event.Payload)
	}
	if payload["workspaceId"] != "ws-1" || payload["affectsBranch"] != true || payload["currentBranch"] != "feature-a" {
		t.Fatalf("unexpected payload: %#v", payload)
	}
}

// receiveTopic reads the next event, which the sink publishes synchronously.
func receiveTopic(t *testing.T, events <-chan eventbus.Event, wantTopic string) eventbus.Event {
	t.Helper()
	select {
	case event := <-events:
		if event.Topic != wantTopic {
			t.Fatalf("event topic = %q, want %q", event.Topic, wantTopic)
		}
		return event
	default:
		t.Fatalf("no %s event published", wantTopic)
		return eventbus.Event{}
	}
}
