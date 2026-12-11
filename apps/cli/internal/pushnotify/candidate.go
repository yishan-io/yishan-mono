// Package pushnotify sends the signed-in user's phones a push notification
// when a top-level ys or Claude Code run waits for input, finishes or fails,
// or an automation's notify action runs, while the user is away from the
// computer.
package pushnotify

import (
	"strings"

	agentkind "yishan/apps/cli/internal/agent/kind"
	"yishan/apps/cli/internal/agent/runstate"
	"yishan/apps/cli/internal/automation/actions/notification"
	eventbus "yishan/apps/cli/internal/events"
)

// Event is what a notification tells the phone.
type Event string

// The events that reach the phone.
const (
	EventWaitInput Event = "wait_input"
	EventFinished  Event = "finished"
	EventFailed    Event = "failed"
	// EventAutomation: an automation's notify action ran.
	EventAutomation Event = "automation"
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
	// automationName and runID are set for EventAutomation.
	automationName string
	runID          string
}

// key identifies a candidate for the dedupe.
func (c candidate) key() string {
	if c.event == EventAutomation {
		return c.runID
	}
	return c.workspaceID + ":" + c.tabID + "|" + string(c.event)
}

// parseCandidate reads an agent.run.changed or automation.notification
// event. Subagent runs never
// publish one, and other agents and states are left out.
func parseCandidate(event eventbus.Event) (candidate, bool) {
	if notification, ok := notification.Parse(event); ok {
		return candidate{
			event: EventAutomation, automationName: shownName(notification.AutomationName),
			runID: notification.RunID,
		}, true
	}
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

// maxShownName is the longest name api-service shows in a push.
const maxShownName = 80

// shownName fits a name into a push title: one line, at most maxShownName.
func shownName(name string) string {
	name = strings.Join(strings.Fields(name), " ")
	if runes := []rune(name); len(runes) > maxShownName {
		return string(runes[:maxShownName-1]) + "…"
	}
	return name
}
