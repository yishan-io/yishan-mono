package terminal

import (
	"bytes"
	"os"
	"os/exec"
	"sync"
	"sync/atomic"
	"time"
)

// maxHistoryBytes bounds the output a session keeps for views that attach later.
const maxHistoryBytes = 1024 * 1024

// exitedSessionRetention is how long an exited session stays listed, so a view
// that is attaching still gets its last output and exit code.
const exitedSessionRetention = time.Minute
const portScanActivityWindow = 15 * time.Second
const portScanHintDebounce = 500 * time.Millisecond

// portScanTailSize is the number of bytes kept from the end of recent PTY
// output so that port announcements split across multiple small read chunks
// are still detected reliably.
const portScanTailSize = 256

type portsChangedListener func([]DetectedPort)

type Manager struct {
	mu                  sync.RWMutex
	nextSubID           atomic.Uint64
	sessions            map[string]*session
	portsListenerMu     sync.RWMutex
	onPortsChanged      portsChangedListener
	portLoopMu          sync.Mutex
	portLoopRunning     bool
	portSnapshotMu      sync.Mutex
	lastPortSnapshotKey string
	// publishedPortPIDs are the PIDs of the ports last published; the scan
	// loop rescans once one of them exits (port_liveness.go).
	publishedPortPIDs    []int
	portScopeWorkspaceID string
	portScanHintCh       chan struct{}
	// portScanOff is whether the user switched the ports control off: then
	// no periodic scan runs and no ports-changed event is sent.
	portScanOff        atomic.Bool
	sessionsListenerMu sync.RWMutex
	onSessionsChanged  sessionLifecycleListener
	sessionEnv         func([]string, StartRequest) []string
	bashRCFile         string
	exitedRetention    time.Duration
	// portLivenessInterval and isProcessAlive drive the published-ports
	// liveness check; tests shorten or fake them.
	portLivenessInterval time.Duration
	isProcessAlive       func(pid int) bool
}

type session struct {
	id                   string
	workspaceID          string
	tabID                string
	paneID               string
	title                string
	agentKind            atomic.Value // string; the agent running in the session, updated by hook events
	cmd                  *exec.Cmd
	pty                  *os.File
	running              atomic.Bool
	exitCode             atomic.Int32
	startedAt            time.Time
	exitedAtUnixNano     atomic.Int64
	lastActivityUnixNano atomic.Int64
	// hasUnsentInput is whether the user typed text not yet sent with Enter
	// (agent_submit.go).
	hasUnsentInput atomic.Bool
	// agentTurn is where the agent in the session is in its turn, from hook
	// events; pending is text to submit once it waits for a prompt again.
	agentTurn          atomic.Int32
	pendingMu          sync.Mutex
	pending            string
	streamMu           sync.Mutex // guards history and subs, so a subscriber misses nothing between them
	history            bytes.Buffer
	subs               map[uint64]*subscriber
	portHintFn         func()
	portScanTail       []byte
	destroyedPublished atomic.Bool
}

type subscriber struct {
	events chan Event
	// isLagging is set when the stream ended because it was not read fast enough.
	isLagging atomic.Bool
	// isCancelled is set when nobody wants the events that are still queued.
	isCancelled atomic.Bool
}

// currentAgentKind returns the agent running in the session, or "" when none.
func (s *session) currentAgentKind() string {
	kind, _ := s.agentKind.Load().(string)
	return kind
}

// SetAgentKindForTab records the agent now running in the sessions started for
// tabID ("" when it stopped), so session listings report it.
func (m *Manager) SetAgentKindForTab(tabID, agentKind string) {
	if tabID == "" {
		return
	}
	m.mu.RLock()
	defer m.mu.RUnlock()
	for _, s := range m.sessions {
		if s.tabID == tabID {
			s.agentKind.Store(agentKind)
		}
	}
}

// SessionIDForTab returns the id of a running session in the tab, so a
// notification about the tab's agent can open that session on the phone.
func (m *Manager) SessionIDForTab(tabID string) (string, bool) {
	sessions := m.tabSessions("", tabID)
	if tabID == "" || len(sessions) == 0 {
		return "", false
	}
	return sessions[0].id, true
}

func NewManager() *Manager {
	return &Manager{
		sessions:             make(map[string]*session),
		portScanHintCh:       make(chan struct{}, 1),
		exitedRetention:      exitedSessionRetention,
		portLivenessInterval: portLivenessInterval,
		isProcessAlive:       processAlive,
	}
}

// ConfigureSession sets the environment callback and optional Bash rcfile for new terminals.
// Call it before starting sessions.
func (m *Manager) ConfigureSession(env func([]string, StartRequest) []string, bashRCFile string) {
	m.sessionEnv = env
	m.bashRCFile = bashRCFile
}

func (m *Manager) SetPortsChangedListener(listener portsChangedListener) {
	m.portsListenerMu.Lock()
	m.onPortsChanged = listener
	m.portsListenerMu.Unlock()
}

func (m *Manager) SetSessionsChangedListener(listener sessionLifecycleListener) {
	m.sessionsListenerMu.Lock()
	m.onSessionsChanged = listener
	m.sessionsListenerMu.Unlock()
}

func (m *Manager) publishPortsChanged(ports []DetectedPort) {
	m.portsListenerMu.RLock()
	listener := m.onPortsChanged
	m.portsListenerMu.RUnlock()
	if listener == nil {
		return
	}
	// The ports reach the frontend as JSON, where no ports must be [] rather than null.
	if ports == nil {
		ports = []DetectedPort{}
	}
	listener(ports)
}

func (m *Manager) publishSessionChanged(event SessionLifecycleEvent) {
	m.sessionsListenerMu.RLock()
	listener := m.onSessionsChanged
	m.sessionsListenerMu.RUnlock()
	if listener == nil {
		return
	}
	listener(event)
}

func (m *Manager) buildSessionLifecycleEvent(s *session, action string, status string) SessionLifecycleEvent {
	return SessionLifecycleEvent{
		Action:      action,
		SessionID:   s.id,
		WorkspaceID: s.workspaceID,
		TabID:       s.tabID,
		PaneID:      s.paneID,
		Title:       s.title,
		AgentKind:   s.currentAgentKind(),
		PID:         s.cmd.Process.Pid,
		Status:      status,
		StartedAt:   s.startedAt.Format(time.RFC3339Nano),
	}
}
