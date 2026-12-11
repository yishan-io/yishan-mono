// Package runstate is the standard event of a top-level agent run changing
// state (started, waiting for the user, finished, failed), published on the
// eventbus as agent.run.changed. It carries facts only: the desktop writes
// the notification text, the workspace status reads the state, the phone
// push and the event hub's agent source read the fields.
package runstate

import (
	"time"

	eventbus "yishan/apps/cli/internal/events"
)

// State is what an agent run does now.
type State string

// The states a run reports.
const (
	Started  State = "started"
	Waiting  State = "waiting"
	Finished State = "finished"
	Failed   State = "failed"
)

// Event is the agent.run.changed payload.
type Event struct {
	// Agent is the agent kind: "ys", "claude", ...
	Agent       string `json:"agent"`
	WorkspaceID string `json:"workspaceId"`
	// SessionID is the tab the run is in: a terminal tab, or a chat tab
	// (a ys chat's tab id is its session id).
	SessionID string `json:"sessionId"`
	// PaneID is the terminal pane of a hook-reported run; empty for chats.
	PaneID     string `json:"paneId,omitempty"`
	State      State  `json:"state"`
	OccurredAt string `json:"occurredAt"`
}

// Publish sends event on the eventbus, stamping its time when unset.
func Publish(events *eventbus.Hub, event Event) {
	if events == nil {
		return
	}
	if event.OccurredAt == "" {
		event.OccurredAt = time.Now().UTC().Format(time.RFC3339Nano)
	}
	events.Publish(eventbus.Event{Topic: eventbus.TopicAgentRunChanged, Payload: event})
}

// Parse reads an agent.run.changed eventbus event.
func Parse(event eventbus.Event) (Event, bool) {
	if event.Topic != eventbus.TopicAgentRunChanged {
		return Event{}, false
	}
	parsed, ok := event.Payload.(Event)
	return parsed, ok
}
