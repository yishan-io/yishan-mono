package hook

import (
	"strings"

	"yishan/apps/cli/internal/agent/runstate"
)

// hookStates maps a normalized hook event to the run state it reports.
var hookStates = map[string]runstate.State{
	"start":      runstate.Started,
	"wait_input": runstate.Waiting,
	"stop":       runstate.Finished,
}

// runEventOf is the run state change a hook event reports; other events
// report none.
func runEventOf(event normalizedEvent) (runstate.Event, bool) {
	// Ignore explicit TaskComplete events from plugins — they are task-level
	// notifications and should not be treated as session-level terminal events.
	if strings.Contains(strings.ToLower(event.rawEventType), "taskcomplete") {
		return runstate.Event{}, false
	}
	state, ok := hookStates[event.eventType]
	if !ok {
		return runstate.Event{}, false
	}
	if state == runstate.Finished && isFailedHookEvent(strings.ToLower(event.rawEventType)) {
		state = runstate.Failed
	}
	return runstate.Event{
		Agent: event.agent, WorkspaceID: event.workspaceID, SessionID: event.tabID, PaneID: event.paneID,
		State: state,
	}, true
}
