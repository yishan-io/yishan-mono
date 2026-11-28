// Package agentsession is the node service of the Yishan agent: it implements
// the agentSession.* RPC methods over the agent host and tracks which tab,
// workspace and connection own each open session. It shares nothing with the
// pi.* service in node/agent.
package agentsession

import (
	"sync"
	"time"

	"yishan/apps/cli/internal/agent/ys/host"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
)

// abortTimeout bounds how long agentSession.abort waits for the session to
// settle before reporting ABORT_TIMEOUT.
const abortTimeout = 10 * time.Second

// WorkspaceResolver resolves the workspace a session is started in.
type WorkspaceResolver interface {
	GetWorkspace(workspaceID string) (workspace.Workspace, error)
}

// Deps are the service's explicit dependencies.
type Deps struct {
	Host       *host.Host
	Workspaces WorkspaceResolver
}

// Service implements rpc.AgentSessionService.
type Service struct {
	deps Deps

	mu       sync.Mutex
	sessions map[string]*openSession
}

var _ rpc.AgentSessionService = (*Service)(nil)

// openSession is one session and who owns it.
type openSession struct {
	session     *host.Session
	tabID       string
	paneID      string
	workspaceID string
	cwd         string
	// connection receives the session's events (phase 2.3).
	connection *rpc.Connection
}

// NewService creates the service.
func NewService(deps Deps) *Service {
	return &Service{deps: deps, sessions: map[string]*openSession{}}
}

// Shutdown stops every open session and closes the host.
func (s *Service) Shutdown() {
	s.mu.Lock()
	s.sessions = map[string]*openSession{}
	s.mu.Unlock()
	s.deps.Host.Close()
}

func (s *Service) lookup(sessionID string) (*openSession, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	open, ok := s.sessions[sessionID]
	if !ok {
		return nil, sessionNotFound(sessionID)
	}
	return open, nil
}

func (s *Service) track(id string, open *openSession) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.sessions[id] = open
}

// untrack removes id only while it still names open: a session reopened under
// the same id meanwhile stays tracked.
func (s *Service) untrack(id string, open *openSession) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.sessions[id] == open {
		delete(s.sessions, id)
	}
}

func (s *Service) snapshotAll() map[string]*openSession {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make(map[string]*openSession, len(s.sessions))
	for id, open := range s.sessions {
		out[id] = open
	}
	return out
}
