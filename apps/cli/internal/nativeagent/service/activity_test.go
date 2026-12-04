package service

import (
	"slices"
	"testing"
)

type recordedActivity struct{ changes []RunChange }

func (a *recordedActivity) RunChanged(change RunChange) { a.changes = append(a.changes, change) }

func (a *recordedActivity) states() []RunState {
	states := make([]RunState, 0, len(a.changes))
	for _, change := range a.changes {
		states = append(states, change.State)
	}
	return states
}

func watch(events ...SessionEvent) *recordedActivity {
	activity := &recordedActivity{}
	watcher := newRunWatcher(activity)
	for seq, event := range events {
		watcher.observe(SessionEventEnvelope{SessionID: "s", WorkspaceID: "w", Seq: uint64(seq + 1), Event: event})
	}
	return activity
}

func TestRunWatcherReportsARunAndItsQuestions(t *testing.T) {
	activity := watch(
		AgentStartEvent{},
		TurnStartEvent{},
		UIRequestEvent{},
		UIRequestEndEvent{Outcome: "answered"},
		MessageEndEvent{Message: AssistantMessage{StopReason: "stop"}},
		AgentSettledEvent{},
		UIRequestEndEvent{Outcome: "expired"}, // after the run: nothing runs again
	)
	want := []RunState{RunStarted, RunWaiting, RunStarted, RunFinished}
	if got := activity.states(); !slices.Equal(got, want) {
		t.Fatalf("states = %v, want %v", got, want)
	}
	if change := activity.changes[0]; change.SessionID != "s" || change.WorkspaceID != "w" {
		t.Fatalf("change = %+v", change)
	}
}

func TestRunWatcherReportsAFailedRunOnlyForItsLastMessage(t *testing.T) {
	failed := watch(
		AgentStartEvent{},
		MessageEndEvent{Message: AssistantMessage{StopReason: "error"}},
		AgentSettledEvent{},
		AgentStartEvent{}, // a new run starts clean
		AgentSettledEvent{},
	)
	if got, want := failed.states(), []RunState{
		RunStarted,
		RunFailed,
		RunStarted,
		RunFinished,
	}; !slices.Equal(
		got,
		want,
	) {
		t.Fatalf("states = %v, want %v", got, want)
	}
}

func TestRunWatcherReportsASessionThatEndedOnItsOwn(t *testing.T) {
	if got := watch(
		AgentStartEvent{},
		SessionEndEvent{Reason: "stopped"},
	).states(); !slices.Equal(
		got,
		[]RunState{RunStarted},
	) {
		t.Fatalf("a stopped session: %v", got)
	}
	if got := watch(SessionEndEvent{Reason: "crashed"}).states(); !slices.Equal(got, []RunState{RunFailed}) {
		t.Fatalf("a crashed session: %v", got)
	}
}
