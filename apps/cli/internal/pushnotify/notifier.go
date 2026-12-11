package pushnotify

import (
	"context"
	"sync"
	"time"

	"github.com/rs/zerolog/log"

	agentkind "yishan/apps/cli/internal/agent/kind"
	eventbus "yishan/apps/cli/internal/events"
)

const (
	// AwayAfter is how long the computer must have had no keyboard or mouse
	// input before the phone is notified: closer than that, the user is at the desk.
	AwayAfter = 3 * time.Minute
	// dedupeWindow drops a repeat of the same event in the same session.
	dedupeWindow = 2 * time.Minute
	sendTimeout  = 20 * time.Second
	queueSize    = 16
)

// Notification is the body of api-service's POST /me/push-notifications.
// Only structured fields: the server writes the text, so no code, diff or
// chat content leaves the computer this way.
type Notification struct {
	Event         Event  `json:"event"`
	AgentKind     string `json:"agentKind,omitempty"`
	WorkspaceName string `json:"workspaceName,omitempty"`
	ProjectName   string `json:"projectName,omitempty"`
	NodeID        string `json:"nodeId"`
	WorkspaceID   string `json:"workspaceId,omitempty"`
	SessionID     string `json:"sessionId,omitempty"`
	// AutomationName names the automation of an EventAutomation push.
	AutomationName string `json:"automationName,omitempty"`
}

// Deps is what the notifier reads and calls.
type Deps struct {
	Events *eventbus.Hub
	NodeID string
	// Enabled reports whether pushes may go out now: signed in and remote access on.
	Enabled func() bool
	// Idle is how long the computer has had no input; ok is false where it cannot be read.
	Idle func(ctx context.Context) (idle time.Duration, ok bool)
	// Names returns the workspace's and its project's names as the phone shows them.
	Names func(ctx context.Context, workspaceID string) (workspace, project string, ok bool)
	// TerminalSession returns the terminal session running in a tab (Claude Code runs in one).
	TerminalSession func(tabID string) (string, bool)
	Send            func(ctx context.Context, notification Notification) error
	Now             func() time.Time
}

// Notifier turns run status notifications into pushes. Sending happens off
// the event loop, so a slow network never holds up the event bus or an agent.
type Notifier struct {
	deps   Deps
	queue  chan candidate
	mu     sync.Mutex
	recent map[string]time.Time
}

// New creates a notifier; Run starts it.
func New(deps Deps) *Notifier {
	if deps.Now == nil {
		deps.Now = time.Now
	}
	return &Notifier{deps: deps, queue: make(chan candidate, queueSize), recent: map[string]time.Time{}}
}

// Start subscribes at once and listens until ctx is canceled; both of its
// goroutines end then.
func (n *Notifier) Start(ctx context.Context) {
	id, events := n.deps.Events.Subscribe()
	go n.sendLoop(ctx)
	go n.listen(ctx, id, events)
}

func (n *Notifier) listen(ctx context.Context, id uint64, events <-chan eventbus.Event) {
	defer n.deps.Events.Unsubscribe(id)
	for {
		select {
		case <-ctx.Done():
			return
		case event, ok := <-events:
			if !ok {
				return
			}
			n.accept(event)
		}
	}
}

// accept queues a candidate that is new and may go out; a full queue drops it.
func (n *Notifier) accept(event eventbus.Event) {
	found, ok := parseCandidate(event)
	if !ok || !n.deps.Enabled() || n.isRepeat(found) {
		return
	}
	select {
	case n.queue <- found:
	default:
		log.Warn().Str("workspaceId", found.workspaceID).Msg("push notification queue full; dropping one")
	}
}

// isRepeat reports whether the same event of the same session went out
// within the dedupe window, and records this one otherwise.
func (n *Notifier) isRepeat(found candidate) bool {
	n.mu.Lock()
	defer n.mu.Unlock()
	now := n.deps.Now()
	key := found.key()
	if last, seen := n.recent[key]; seen && now.Sub(last) < dedupeWindow {
		return true
	}
	for old, at := range n.recent {
		if now.Sub(at) >= dedupeWindow {
			delete(n.recent, old)
		}
	}
	n.recent[key] = now
	return false
}

func (n *Notifier) sendLoop(ctx context.Context) {
	for {
		select {
		case <-ctx.Done():
			return
		case found := <-n.queue:
			n.send(ctx, found)
		}
	}
}

// send pushes one candidate unless the user is at the computer. Failures are
// logged: a push is a convenience and never an error for the agent.
func (n *Notifier) send(ctx context.Context, found candidate) {
	if idle, ok := n.deps.Idle(ctx); ok && idle < AwayAfter {
		log.Debug().Dur("idle", idle).Msg("user is at the computer; no push notification")
		return
	}
	notification, ok := n.notification(ctx, found)
	if !ok {
		return
	}
	sendCtx, cancel := context.WithTimeout(ctx, sendTimeout)
	defer cancel()
	if err := n.deps.Send(sendCtx, notification); err != nil {
		log.Warn().Err(err).Str("workspaceId", found.workspaceID).Msg("send push notification")
	}
}

// notification fills in the names and the session the phone opens; a
// workspace that is gone sends nothing.
func (n *Notifier) notification(ctx context.Context, found candidate) (Notification, bool) {
	if found.event == EventAutomation {
		return Notification{Event: EventAutomation, NodeID: n.deps.NodeID, AutomationName: found.automationName}, true
	}
	workspaceName, projectName, ok := n.deps.Names(ctx, found.workspaceID)
	if !ok {
		return Notification{}, false
	}
	sessionID := found.tabID // a ys chat's tab id is its session id
	if found.agent == agentkind.Claude {
		sessionID, _ = n.deps.TerminalSession(found.tabID)
	}
	return Notification{
		Event: found.event, AgentKind: found.agent, WorkspaceName: workspaceName, ProjectName: projectName,
		NodeID: n.deps.NodeID, WorkspaceID: found.workspaceID, SessionID: sessionID,
	}, true
}
