// Package pushnotify sends the signed-in user's phones a push notification
// when a top-level ys or Claude Code run waits for input, finishes or fails,
// while the user is away from the computer.
package pushnotify

import (
	"strings"

	agentkind "yishan/apps/cli/internal/agent/kind"
	eventbus "yishan/apps/cli/internal/events"
)

// Event is what a notification tells the phone.
type Event string

// The events that reach the phone.
const (
	EventWaitInput Event = "wait_input"
	EventFinished  Event = "finished"
	EventFailed    Event = "failed"
)

// events maps the desktop notification's event type to the phone's.
var events = map[string]Event{
	"pending-question": EventWaitInput,
	"run-finished":     EventFinished,
	"run-failed":       EventFailed,
}

// agents are the agents whose runs reach the phone.
var agents = map[string]bool{agentkind.Yishan: true, agentkind.Claude: true}

// candidate is a run status change that may become a notification.
type candidate struct {
	agent       string
	workspaceID string
	tabID       string
	// sessionKey is "workspaceId:tabId:paneId"; with the event it keys the dedupe.
	sessionKey string
	event      Event
}

// parseCandidate reads a notification.event payload. Subagent runs never
// publish one, and other agents and event types are left out.
func parseCandidate(event eventbus.Event) (candidate, bool) {
	payload, ok := event.Payload.(map[string]any)
	if event.Topic != eventbus.TopicNotificationEvent || !ok {
		return candidate{}, false
	}
	agent, _ := payload["agent"].(string)
	workspaceID, _ := payload["workspaceId"].(string)
	eventType, _ := payload["notificationEventType"].(string)
	status, _ := payload["observerStatus"].(map[string]string)
	phoneEvent, known := events[eventType]
	if !known || !agents[agent] || workspaceID == "" {
		return candidate{}, false
	}
	sessionKey := status["sessionKey"]
	parts := strings.Split(sessionKey, ":")
	if len(parts) < 2 || parts[1] == "" {
		return candidate{}, false
	}
	return candidate{
		agent: agent, workspaceID: workspaceID, tabID: parts[1],
		sessionKey: sessionKey, event: phoneEvent,
	}, true
}
