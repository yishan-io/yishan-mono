package service

import (
	"slices"
	"testing"
	"yishan/apps/cli/internal/agent/runstate"
)

type recordedActivity struct {
	changes []RunChange
	uses    []MessageUse
}

func (a *recordedActivity) RunChanged(change RunChange) { a.changes = append(a.changes, change) }

func (a *recordedActivity) MessageUsed(use MessageUse) { a.uses = append(a.uses, use) }

func (a *recordedActivity) states() []runstate.State {
	states := make([]runstate.State, 0, len(a.changes))
	for _, change := range a.changes {
		states = append(states, change.State)
	}
	return states
}

func watch(events ...SessionEvent) *recordedActivity {
	activity := &recordedActivity{}
	watcher := newRunWatcher(activity, "")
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
	want := []runstate.State{runstate.Started, runstate.Waiting, runstate.Started, runstate.Finished}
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
	if got, want := failed.states(), []runstate.State{
		runstate.Started,
		runstate.Failed,
		runstate.Started,
		runstate.Finished,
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
		[]runstate.State{runstate.Started},
	) {
		t.Fatalf("a stopped session: %v", got)
	}
	if got := watch(SessionEndEvent{Reason: "crashed"}).states(); !slices.Equal(
		got, []runstate.State{runstate.Failed},
	) {
		t.Fatalf("a crashed session: %v", got)
	}
}

func TestRunWatcherReportsTheUsageOfStoredAnswers(t *testing.T) {
	usage := &Usage{Input: 10, Output: 5, TotalTokens: 15}
	answer := func(entryID string, toolCalls int) AssistantMessage {
		content := []ContentBlock{TextBlock{Text: "ok"}}
		for range toolCalls {
			content = append(content, ToolCallBlock{ID: "c", Name: "bash"})
		}
		return AssistantMessage{
			MessageIdentity: MessageIdentity{EntryID: entryID, Timestamp: 1_700_000_000_000},
			Model:           "flash", Usage: usage, Content: content,
		}
	}
	activity := watch(
		MessageEndEvent{Message: UserMessage{}},
		MessageEndEvent{Message: answer("e1", 2)},
		MessageEndEvent{Message: answer("e2", 0)},
		MessageEndEvent{
			Message: answer("", 0),
		}, // not stored: no entry yet
		MessageEndEvent{Message: AssistantMessage{MessageIdentity: MessageIdentity{EntryID: "e3"}}}, // no usage
	)
	if len(activity.uses) != 2 {
		t.Fatalf("uses = %+v", activity.uses)
	}
	first, second := activity.uses[0], activity.uses[1]
	if !first.StartsTurn || first.ToolCalls != 2 || first.EntryID != "e1" || first.Model != "flash" ||
		first.SessionID != "s" || first.WorkspaceID != "w" || first.At.UnixMilli() != 1_700_000_000_000 {
		t.Fatalf("first = %+v", first)
	}
	if second.StartsTurn || second.ToolCalls != 0 || second.Usage.TotalTokens != 15 {
		t.Fatalf("second = %+v", second)
	}
}
