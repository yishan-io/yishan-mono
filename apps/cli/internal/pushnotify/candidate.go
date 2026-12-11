// Package pushnotify sends the signed-in user's phones a push notification
// when a top-level ys or Claude Code run waits for input, finishes or fails,
// while the user is away from the computer.
package pushnotify

import (
	agentkind "yishan/apps/cli/internal/agent/kind"
	"yishan/apps/cli/internal/agent/runstate"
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

// events maps a run state to the phone's event; a started run sends none.
var events = map[runstate.State]Event{
	runstate.Waiting:  EventWaitInput,
	runstate.Finished: EventFinished,
	runstate.Failed:   EventFailed,
}

// agents are the agents whose runs reach the phone.
var agents = map[string]bool{agentkind.Yishan: true, agentkind.Claude: true}

// candidate is a run status change that may become a notification.
type candidate struct {
	agent       string
	workspaceID string
	tabID       string
	event       Event
}

// key identifies a candidate for the dedupe.
func (c candidate) key() string {
	return c.workspaceID + ":" + c.tabID + "|" + string(c.event)
}

// parseCandidate reads an agent.run.changed event. Subagent runs never
// publish one, and other agents and states are left out.
func parseCandidate(event eventbus.Event) (candidate, bool) {
	changed, ok := runstate.Parse(event)
	if !ok {
		return candidate{}, false
	}
	phoneEvent, known := events[changed.State]
	if !known || !agents[changed.Agent] || changed.WorkspaceID == "" || changed.SessionID == "" {
		return candidate{}, false
	}
	return candidate{
		agent: changed.Agent, workspaceID: changed.WorkspaceID, tabID: changed.SessionID, event: phoneEvent,
	}, true
}
