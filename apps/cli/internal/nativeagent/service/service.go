// Package service is the daemon service of the Yishan agent: it serves the
// agentSession.* RPC methods over the agent host and tracks which tab,
// workspace and connection own each open session.
package service

import (
	"context"
	"sync"
	"time"

	"yishan/apps/cli/internal/agent/claudestream"
	"yishan/apps/cli/internal/agent/sidequestion"
	"yishan/apps/cli/internal/nativeagent"
	"yishan/apps/cli/internal/nativeagent/delegation"
	"yishan/apps/cli/internal/nativeagent/session"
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
	Agent      *nativeagent.Agent
	Workspaces WorkspaceResolver
	// Activity receives the sessions' run state changes; nil for none.
	Activity Activity
	// Claude opens Claude Code sessions; nil leaves them unavailable.
	Claude ClaudeLauncher
	// BlockedWrites says which folders a finished session was refused by
	// the write limits; nil or empty for none. A scheduled run adds it to
	// its reply, as nobody could allow them during the run.
	BlockedWrites func(ctx context.Context, sessionID string) string
	// PromptSuggestions reports whether the user turned prompt suggestions
	// on; nil means off.
	PromptSuggestions func() bool
}

// Service serves the agentSession.* methods (Register).
type Service struct {
	deps Deps

	mu       sync.Mutex
	sessions map[string]*openSession
	closing  map[string]int // workspace id -> cleanups in progress
	// claudeStarts holds the Claude Code sessions being opened, by session
	// id; a channel closes when its start ended.
	claudeStarts map[string]chan struct{}

	logins *loginRegistry
	// runner runs the sessions' subagents.
	runner *delegation.Runner

	// off is why the agent is unavailable, in a service from Unavailable.
	off error
}

// Unavailable is a service for a Yishan agent that could not start: every
// call fails with HOST_FAILURE and the reason.
func Unavailable(reason error) *Service { return &Service{off: reason} }

// openSession is one session and who owns it.
type openSession struct {
	session *session.Session // nil for a Claude Code session
	// claude is set for a Claude Code session.
	claude *claudestream.Session
	// claudeChild is set for a Claude Code sub-agent opened for reading.
	claudeChild *claudeChildView
	tabID       string
	paneID      string
	workspaceID string
	cwd         string
	// events numbers the session's events and delivers them to its connection.
	events      *eventLog
	ui          *uiPort // nil for a subagent: it asks through its parent
	unsubscribe func()
	// child is set for a subagent's session.
	child *childInfo
	// scheduled is set for a scheduled job's session, which takes no prompt.
	scheduled scheduledUse
	// readOnly is set for a session started with only reading tools.
	readOnly bool
}

// scheduledUse is who holds a scheduled job's session open.
type scheduledUse int

const (
	notScheduled scheduledUse = iota
	// scheduledRun: RunScheduled drives it and stops it when the run ends.
	scheduledRun
	// scheduledView: it was opened from its transcript to be read.
	scheduledView
)

// snapshot is the session's state with the last event seq and any question
// still waiting for an answer.
func (o *openSession) snapshot(id string, lastSeq uint64) SessionSnapshot {
	snapshot := o.runtime().snapshot(id)
	snapshot.Seq = lastSeq
	snapshot.ReadOnly = o.readOnly
	if o.ui != nil {
		snapshot.PendingUIRequest = o.ui.oldestPending()
	}
	if o.session != nil && !o.answersSideQuestions() {
		snapshot.Unsupported = append(snapshot.Unsupported, sidequestion.MethodAsk)
	}
	if o.child != nil {
		snapshot.ParentSessionID, snapshot.RunID, snapshot.Role = o.child.parentID, o.child.runID, o.child.role
	}
	return snapshot
}

// close ends the session's event stream: the last held message, then
// session_end, then the queued events drain to the connection.
func (o *openSession) close(reason string) {
	o.unsubscribe()
	o.events.append(SessionEndEvent{Reason: reason})
	o.events.close()
}

// NewService creates the service.
func NewService(deps Deps) *Service {
	s := &Service{
		deps:     deps,
		sessions: map[string]*openSession{},
		closing:  map[string]int{},

		claudeStarts: map[string]chan struct{}{},

		logins: newLoginRegistry(),
	}
	s.runner = s.newRunner()
	return s
}

// Shutdown stops every subagent run and every open session, ending its event
// stream, then closes the host.
func (s *Service) Shutdown() {
	s.logins.cancelAll()
	s.runner.Shutdown()
	s.mu.Lock()
	open := s.sessions
	s.sessions = map[string]*openSession{}
	s.mu.Unlock()
	var wg sync.WaitGroup
	for _, session := range open {
		wg.Go(func() {
			session.runtime().stop()
			session.close("stopped")
		})
	}
	wg.Wait()
	s.deps.Agent.Close()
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

// trackUnlessClosing registers open unless its workspace started closing
// while the session was being opened.
func (s *Service) trackUnlessClosing(id string, open *openSession) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.closing[open.workspaceID] > 0 {
		return false
	}
	s.sessions[id] = open
	return true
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
