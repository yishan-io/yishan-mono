package service

import (
	"reflect"
	"testing"
	"time"
	eventbus "yishan/apps/cli/internal/events"
	"yishan/apps/cli/internal/workspace"
)

func collectUntil(
	t *testing.T,
	ch <-chan eventbus.Event,
	terminalTopic string,
	timeout time.Duration,
) []eventbus.Event {
	t.Helper()
	var collected []eventbus.Event
	deadline := time.After(timeout)
	for {
		select {
		case event := <-ch:
			collected = append(collected, event)
			if event.Topic == terminalTopic {
				return collected
			}
		case <-deadline:
			t.Fatalf("timed out waiting for %q; collected: %v", terminalTopic, eventTopicNames(collected))
		}
	}
}

// collectFor drains the event channel for the grace period and returns what
// arrived. Used after a terminal event to prove no further lifecycle events
// were emitted.

func collectFor(t *testing.T, ch <-chan eventbus.Event, grace time.Duration) []eventbus.Event {
	t.Helper()
	var collected []eventbus.Event
	deadline := time.After(grace)
	for {
		select {
		case event := <-ch:
			collected = append(collected, event)
		case <-deadline:
			return collected
		}
	}
}

func eventTopicNames(events []eventbus.Event) []string {
	names := make([]string, 0, len(events))
	for _, event := range events {
		names = append(names, event.Topic)
	}
	return names
}

func lifecycleTopicNames(events []eventbus.Event) []string {
	var names []string
	for _, event := range events {
		if lifecycleEventTopics[event.Topic] {
			names = append(names, event.Topic)
		}
	}
	return names
}

func assertTopicSequence(t *testing.T, events []eventbus.Event, want []string) {
	t.Helper()
	got := lifecycleTopicNames(events)
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("lifecycle topic sequence = %v, want %v", got, want)
	}
}

func decodeCreateStartedEvent(t *testing.T, event eventbus.Event) workspace.StartedEvent {
	t.Helper()
	started, ok := event.Payload.(workspace.StartedEvent)
	if !ok {
		t.Fatalf("workspaceCreateStarted payload = %T, want workspace.StartedEvent", event.Payload)
	}
	return started
}

func decodeProgressEvents(t *testing.T, events []eventbus.Event) []workspace.CreateProgressEvent {
	t.Helper()
	var progress []workspace.CreateProgressEvent
	for _, event := range events {
		if event.Topic != eventbus.TopicWorkspaceCreateProgress {
			continue
		}
		progressEvent, ok := event.Payload.(workspace.CreateProgressEvent)
		if !ok {
			t.Fatalf("workspaceCreateProgress payload = %T, want workspace.CreateProgressEvent", event.Payload)
		}
		progress = append(progress, progressEvent)
	}
	return progress
}

func progressStepSequence(progress []workspace.CreateProgressEvent) []string {
	out := make([]string, 0, len(progress))
	for _, event := range progress {
		out = append(out, event.StepID+":"+string(event.Status))
	}
	return out
}

// newBehaviorHandler builds a handler with the given runtime and node. When
// database is non-nil it is attached directly (bypassing SetLocalDatabase so
// no token-usage collector is wired into the test).

// expectNoEvent fails when an event arrives within the wait window.
func expectNoEvent(t *testing.T, events <-chan eventbus.Event, wait time.Duration) {
	t.Helper()
	select {
	case event := <-events:
		t.Fatalf("expected no event, got topic %q", event.Topic)
	case <-time.After(wait):
	}
}

var lifecycleEventTopics = map[string]bool{
	"workspace.snapshot.changed": true,
	"workspace.create.started":   true,
	"workspace.create.progress":  true,
	"workspace.create.completed": true,
	"workspace.create.failed":    true,
	"workspace.state.changed":    true,
}

func findTopic(events []eventbus.Event, topic string) eventbus.Event {
	for _, event := range events {
		if event.Topic == topic {
			return event
		}
	}
	return eventbus.Event{}
}
