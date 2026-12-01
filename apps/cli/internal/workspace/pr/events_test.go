package pr

import (
	"testing"
	eventbus "yishan/apps/cli/internal/events"
	"yishan/apps/cli/internal/workspace"
)

func TestPublishUpdated_PublishesPullRequestPayload(t *testing.T) {
	hub := eventbus.NewHub()
	subscriptionID, events := hub.Subscribe()
	defer hub.Unsubscribe(subscriptionID)

	PublishUpdated(hub, UpdatedEvent{
		WorkspaceID:           "ws-1",
		WorkspaceWorktreePath: "/tmp/ws-1",
		PullRequest:           &workspace.PullRequest{Number: 42, Status: "open"},
	})

	event := receiveTopic(t, events, "workspace.pullRequest.updated")
	payload, ok := event.Payload.(map[string]any)
	if !ok {
		t.Fatalf("payload type = %T, want map[string]any", event.Payload)
	}
	if payload["workspaceId"] != "ws-1" || payload["workspaceWorktreePath"] != "/tmp/ws-1" {
		t.Fatalf("unexpected payload: %#v", payload)
	}
	pullRequest, ok := payload["pullRequest"].(*workspace.PullRequest)
	if !ok || pullRequest == nil || pullRequest.Number != 42 || pullRequest.Status != "open" {
		t.Fatalf("unexpected pull request payload: %#v", payload["pullRequest"])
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
