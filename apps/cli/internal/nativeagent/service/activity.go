package service

import "sync"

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
}

// Activity receives what sessions do, for the daemon's agent status and
// notifications. It is called on the session's event goroutine and must not
// block.
type Activity interface {
	RunChanged(change RunChange)
}

// runWatcher turns one session's events into run state changes.
type runWatcher struct {
	activity Activity

	mu         sync.Mutex
	running    bool
	lastFailed bool // the run's last assistant message stopped with an error
}

func newRunWatcher(activity Activity) *runWatcher {
	return &runWatcher{activity: activity}
}

// observe is called with every event of the session, in seq order.
func (w *runWatcher) observe(envelope SessionEventEnvelope) {
	if state, ok := w.next(envelope.Event); ok {
		w.activity.RunChanged(RunChange{
			WorkspaceID: envelope.WorkspaceID, SessionID: envelope.SessionID, State: state,
		})
	}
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
