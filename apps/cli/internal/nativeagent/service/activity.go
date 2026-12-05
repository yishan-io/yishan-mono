package service

import (
	"sync"
	"time"
)

// RunState is where a session's run is.
type RunState string

const (
	RunStarted  RunState = "started"
	RunWaiting  RunState = "waiting" // a question waits for the user
	RunFinished RunState = "finished"
	RunFailed   RunState = "failed"
)

// RunChange is one change of a session's run state.
type RunChange struct {
	WorkspaceID string
	SessionID   string
	State       RunState
	// ParentSessionID is set for a subagent's run: its parent shows the run,
	// and the parent's own transcript holds what to remember of it.
	ParentSessionID string
	// Scheduled marks the run of a scheduled job, which nobody watches.
	Scheduled bool
}

// MessageUse is the token usage of one assistant message, reported once it
// is stored in the session (EntryID set).
type MessageUse struct {
	WorkspaceID string
	SessionID   string
	EntryID     string
	At          time.Time
	Model       string
	Usage       Usage
	ToolCalls   int
	// StartsTurn marks the first answer to a user message.
	StartsTurn bool
}

// Activity receives what sessions do, for the daemon's agent status,
// notifications and token usage. It is called on the session's event
// goroutine and must return quickly.
type Activity interface {
	RunChanged(change RunChange)
	MessageUsed(use MessageUse)
}

// runWatcher turns one session's events into run state changes.
type runWatcher struct {
	activity Activity
	parentID string // the parent of a subagent's session
	// scheduled is set for a scheduled job's session.
	scheduled bool

	mu         sync.Mutex
	running    bool
	lastFailed bool // the run's last assistant message stopped with an error
	newTurn    bool // a user message waits for its first answer
}

func newRunWatcher(activity Activity, parentID string) *runWatcher {
	return &runWatcher{activity: activity, parentID: parentID}
}

// observe is called with every event of the session, in seq order.
func (w *runWatcher) observe(envelope SessionEventEnvelope) {
	if use, ok := w.messageUse(envelope); ok {
		w.activity.MessageUsed(use)
	}
	if state, ok := w.next(envelope.Event); ok {
		w.activity.RunChanged(RunChange{
			WorkspaceID: envelope.WorkspaceID, SessionID: envelope.SessionID, State: state,
			ParentSessionID: w.parentID, Scheduled: w.scheduled,
		})
	}
}

func (w *runWatcher) messageUse(envelope SessionEventEnvelope) (MessageUse, bool) {
	end, ok := envelope.Event.(MessageEndEvent)
	if !ok {
		return MessageUse{}, false
	}
	w.mu.Lock()
	defer w.mu.Unlock()
	if _, ok := end.Message.(UserMessage); ok {
		w.newTurn = true
	}
	message, ok := end.Message.(AssistantMessage)
	if !ok || message.Usage == nil || message.EntryID == "" {
		return MessageUse{}, false
	}
	use := MessageUse{
		WorkspaceID: envelope.WorkspaceID, SessionID: envelope.SessionID, EntryID: message.EntryID,
		At: time.UnixMilli(message.Timestamp), Model: message.Model, Usage: *message.Usage,
		ToolCalls: countToolCalls(message.Content), StartsTurn: w.newTurn,
	}
	w.newTurn = false
	return use, true
}

func countToolCalls(content []ContentBlock) int {
	count := 0
	for _, block := range content {
		if _, ok := block.(ToolCallBlock); ok {
			count++
		}
	}
	return count
}

func (w *runWatcher) next(event SessionEvent) (RunState, bool) {
	w.mu.Lock()
	defer w.mu.Unlock()
	switch event := event.(type) {
	case AgentStartEvent:
		w.running, w.lastFailed = true, false
		return RunStarted, true
	case MessageEndEvent:
		if message, ok := event.Message.(AssistantMessage); ok {
			w.lastFailed = message.StopReason == "error"
		}
	case UIRequestEvent:
		return RunWaiting, true
	case UIRequestEndEvent:
		return RunStarted, w.running
	case AgentSettledEvent:
		w.running = false
		if w.lastFailed {
			return RunFailed, true
		}
		return RunFinished, true
	case SessionEndEvent:
		// A stop is the user's (or a closing workspace's) and needs no notice.
		w.running = false
		return RunFailed, event.Reason != "stopped"
	}
	return "", false
}
