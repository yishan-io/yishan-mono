package terminal

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"runtime"
	"sort"
	"strings"
	"time"

	"yishan/apps/cli/internal/apperror"

	"github.com/creack/pty"
	"github.com/rs/zerolog/log"
)

func (m *Manager) Start(_ context.Context, cwd string, req StartRequest) (StartResponse, error) {
	command, args := resolveCommand(req, runtime.GOOS, os.Getenv("SHELL"), m.bashRCFile)

	cmd := exec.Command(command, args...)
	cmd.Dir = cwd
	cmd.Env = m.resolveSessionEnv(resolveEnv(os.Environ(), req.Env), req)

	ptyFile, err := pty.Start(cmd)
	if err != nil {
		return StartResponse{}, err
	}

	// Unique across daemon runs: a view may still ask for a session of the previous run.
	id := "term-" + strings.ToLower(rand.Text())
	s := &session{
		id:          id,
		workspaceID: req.WorkspaceID,
		tabID:       req.TabID,
		paneID:      req.PaneID,
		title:       strings.TrimSpace(req.Title),
		cmd:         cmd,
		pty:         ptyFile,
		startedAt:   time.Now().UTC(),
		subs:        make(map[uint64]*subscriber),
	}
	s.agentKind.Store(req.AgentKind)
	s.portHintFn = m.requestPortScanHint
	s.running.Store(true)
	s.exitCode.Store(-1)
	s.lastActivityUnixNano.Store(time.Now().UTC().UnixNano())

	m.mu.Lock()
	m.sessions[id] = s
	m.mu.Unlock()
	m.ensurePortScanLoop()

	m.publishSessionChanged(m.buildSessionLifecycleEvent(s, "created", "running"))

	go s.capture()
	go m.waitForExit(s)

	return StartResponse{SessionID: id}, nil
}

func (m *Manager) waitForExit(s *session) {
	err := s.cmd.Wait()
	code := 0
	if err != nil {
		code = -1
		var exitErr *exec.ExitError
		if errors.As(err, &exitErr) {
			code = exitErr.ExitCode()
		}
	}
	s.exitCode.Store(int32(code))
	s.running.Store(false)
	s.exitedAtUnixNano.Store(time.Now().UTC().UnixNano())
	_ = s.pty.Close()
	m.requestPortScanHint()

	s.recordExit(code)
	if s.destroyedPublished.CompareAndSwap(false, true) {
		m.publishSessionChanged(m.buildSessionLifecycleEvent(s, "destroyed", "exited"))
	}
	time.AfterFunc(m.exitedRetention, func() { m.forget(s) })
}

func (m *Manager) forget(s *session) {
	m.mu.Lock()
	defer m.mu.Unlock()
	delete(m.sessions, s.id)
}

func (m *Manager) ListSessions(req ListSessionsRequest) []SessionSummary {
	m.mu.RLock()
	sessions := make([]*session, 0, len(m.sessions))
	for _, s := range m.sessions {
		sessions = append(sessions, s)
	}
	m.mu.RUnlock()

	out := make([]SessionSummary, 0, len(sessions))
	for _, s := range sessions {
		running := s.running.Load()
		if !running && !req.IncludeExited {
			continue
		}

		status := "exited"
		if running {
			status = "running"
		}

		summary := SessionSummary{
			SessionID:   s.id,
			WorkspaceID: s.workspaceID,
			TabID:       s.tabID,
			PaneID:      s.paneID,
			Title:       s.title,
			AgentKind:   s.currentAgentKind(),
			AgentStatus: s.agentStatus(),
			PID:         s.cmd.Process.Pid,
			Status:      status,
			StartedAt:   s.startedAt.Format(time.RFC3339Nano),
		}
		if exitedAtUnixNano := s.exitedAtUnixNano.Load(); exitedAtUnixNano > 0 {
			summary.ExitedAt = time.Unix(0, exitedAtUnixNano).UTC().Format(time.RFC3339Nano)
		}
		out = append(out, summary)
	}

	sort.Slice(out, func(i, j int) bool {
		return out[i].SessionID < out[j].SessionID
	})
	return out
}

func (m *Manager) Stop(ctx context.Context, req StopRequest) (StopResponse, error) {
	s, err := m.session(req.SessionID)
	if err != nil {
		return StopResponse{}, err
	}

	if s.running.Load() {
		// The listener cleanup is best effort: the shell still stops when it
		// fails, and killing its process group ends most children anyway.
		if err := stopListeningProcessesForSession(ctx, s); err != nil {
			log.Warn().Err(err).Str("sessionId", s.id).Msg("terminal listener cleanup failed")
		}
		if err := stopProcess(s.cmd); err != nil {
			return StopResponse{}, err
		}
		s.running.Store(false)
	}
	_ = s.pty.Close()
	s.endStreams()

	if s.destroyedPublished.CompareAndSwap(false, true) {
		m.publishSessionChanged(m.buildSessionLifecycleEvent(s, "destroyed", "exited"))
	}

	m.forget(s)
	m.requestPortScanHint()

	return StopResponse{Stopped: true}, nil
}

func (m *Manager) StopAllForWorkspace(ctx context.Context, workspaceID string) []error {
	m.mu.RLock()
	var targets []*session
	for _, s := range m.sessions {
		if s.workspaceID == workspaceID {
			targets = append(targets, s)
		}
	}
	m.mu.RUnlock()

	var errs []error
	for _, s := range targets {
		if s.running.Load() {
			if err := stopListeningProcessesForSession(ctx, s); err != nil {
				errs = append(errs, fmt.Errorf("session %s: cleanup port-listening processes: %w", s.id, err))
			}
			if err := stopProcess(s.cmd); err != nil {
				errs = append(errs, fmt.Errorf("session %s: stop process: %w", s.id, err))
			}
			s.running.Store(false)
		}
		_ = s.pty.Close()
		s.endStreams()

		if s.destroyedPublished.CompareAndSwap(false, true) {
			m.publishSessionChanged(m.buildSessionLifecycleEvent(s, "destroyed", "exited"))
		}

		m.forget(s)
	}

	return errs
}

func (m *Manager) Resize(req ResizeRequest) (ResizeResponse, error) {
	s, err := m.session(req.SessionID)
	if err != nil {
		return ResizeResponse{}, err
	}

	if req.Cols == 0 || req.Rows == 0 {
		return ResizeResponse{}, apperror.New(apperror.InvalidParams, "cols and rows are required")
	}

	if err := pty.Setsize(s.pty, &pty.Winsize{Cols: req.Cols, Rows: req.Rows}); err != nil {
		return ResizeResponse{}, err
	}

	return ResizeResponse{Resized: true}, nil
}

// Subscribe returns the session's output so far together with the events that
// follow it, so nothing is missed or repeated in between.
func (m *Manager) Subscribe(req SubscribeRequest) (subscription, error) {
	s, err := m.session(req.SessionID)
	if err != nil {
		return subscription{}, err
	}

	s.streamMu.Lock()
	defer s.streamMu.Unlock()

	sub := subscription{
		ID: m.nextSubID.Add(1),
		// Never nil: it reaches the renderer as JSON, where no history is "" rather than null.
		History: append([]byte{}, s.history.Bytes()...),
		Running: s.running.Load(),
	}
	subscriber := &subscriber{events: make(chan Event, 256)}
	sub.Subscriber = subscriber
	if sub.Running {
		s.subs[sub.ID] = subscriber
	} else {
		close(subscriber.events)
	}
	return sub, nil
}

func (m *Manager) Unsubscribe(req UnsubscribeRequest) (UnsubscribeResponse, error) {
	s, err := m.session(req.SessionID)
	if err != nil {
		return UnsubscribeResponse{}, err
	}

	s.streamMu.Lock()
	defer s.streamMu.Unlock()

	sub, ok := s.subs[req.SubscriptionID]
	if !ok {
		return UnsubscribeResponse{}, apperror.New(apperror.NotFound, "terminal subscription not found")
	}
	delete(s.subs, req.SubscriptionID)
	sub.isCancelled.Store(true)
	close(sub.events)
	return UnsubscribeResponse{Unsubscribed: true}, nil
}

func (m *Manager) session(id string) (*session, error) {
	if id == "" {
		return nil, apperror.New(apperror.InvalidParams, "sessionId is required")
	}

	m.mu.RLock()
	s, ok := m.sessions[id]
	m.mu.RUnlock()
	if !ok {
		return nil, apperror.New(apperror.NotFound, "terminal session not found")
	}
	return s, nil
}

func (m *Manager) resolveSessionEnv(baseEnv []string, req StartRequest) []string {
	if m.sessionEnv == nil {
		return baseEnv
	}
	return m.sessionEnv(baseEnv, req)
}
