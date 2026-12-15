package service

import (
	"context"
	"errors"
	"fmt"

	"yishan/apps/cli/internal/agent/claudestream"
	"yishan/apps/cli/internal/agent/transcript"
	"yishan/apps/cli/internal/nativeagent/conversation"
	"yishan/apps/cli/internal/nativeagent/ui"
	"yishan/apps/cli/internal/rpc"
)

// ClaudeLaunch is who a Claude Code session runs for.
type ClaudeLaunch struct {
	SessionID   string
	CWD         string
	WorkspaceID string
	// WorkspacePath is the workspace's folder, which CWD is in.
	WorkspacePath string
	ProjectID     string
	TabID         string
	PaneID        string
	// UI asks the user to approve Claude's tool calls and answer its questions.
	UI ui.Port
	// ReadOnly offers Claude only tools that read and search.
	ReadOnly bool
}

// ClaudeLauncher opens a Claude Code session: it finds the claude binary and
// gives it the environment a Yishan terminal's Claude gets.
type ClaudeLauncher func(ctx context.Context, launch ClaudeLaunch) (*claudestream.Session, error)

// startClaude opens a Claude Code chat. A session id with a transcript
// resumes it. Its run state reaches the desktop through the Claude hooks the
// user installed, as a terminal's Claude does, so it does not report to
// Activity, which would count it twice.
func (s *Service) startClaude(
	ctx context.Context, connection *rpc.Connection, req AgentSessionStartParams,
) (SessionSnapshot, error) {
	if s.deps.Claude == nil {
		return SessionSnapshot{}, NewAgentSessionError(rpc.CodeServerError, ReasonAgentUnavailable,
			"Claude Code chats are not available in this daemon")
	}
	ws, err := s.deps.Workspaces.GetWorkspace(req.WorkspaceID)
	if err != nil {
		return SessionSnapshot{}, invalidParams(fmt.Sprintf("unknown workspace %s: %v", req.WorkspaceID, err))
	}
	if s.isClosing(req.WorkspaceID) {
		return SessionSnapshot{}, workspaceClosing(req.WorkspaceID)
	}
	endStart, err := s.beginClaudeStart(ctx, req.SessionID)
	if err != nil {
		return SessionSnapshot{}, err
	}
	defer endStart()
	events := newEventLog(req.SessionID, req.TabID, req.WorkspaceID, sinkOf(connection))
	port := newUIPort(events)
	claude, err := s.deps.Claude(ctx, ClaudeLaunch{
		SessionID: req.SessionID, CWD: req.CWD, WorkspaceID: ws.ID, WorkspacePath: ws.Path, ProjectID: ws.ProjectID,
		TabID: req.TabID, PaneID: req.PaneID, UI: port, ReadOnly: req.ReadOnly,
	})
	if err != nil {
		events.close()
		return SessionSnapshot{}, NewAgentSessionError(rpc.CodeServerError, ReasonAgentUnavailable, err.Error())
	}
	unsubscribe := claude.Subscribe(func(event conversation.Event) { events.append(toWireEvent(event)) })
	open := &openSession{
		claude: claude, tabID: req.TabID, paneID: req.PaneID, workspaceID: req.WorkspaceID, cwd: req.CWD,
		events: events, ui: port, unsubscribe: unsubscribe, readOnly: req.ReadOnly,
	}
	if !s.trackUnlessClosing(req.SessionID, open) {
		claude.Stop()
		open.close("stopped")
		return SessionSnapshot{}, workspaceClosing(req.WorkspaceID)
	}
	return open.snapshot(req.SessionID, 0), nil
}

// beginClaudeStart claims the start of a session, so two clients that open it
// at once (the desktop and the phone) never run two claude processes on it: the
// second waits for the first and then finds the session open, or starts it
// itself when the first failed. The caller ends the claim with the returned func.
func (s *Service) beginClaudeStart(ctx context.Context, sessionID string) (func(), error) {
	for {
		s.mu.Lock()
		if _, isOpen := s.sessions[sessionID]; isOpen {
			s.mu.Unlock()
			return nil, NewAgentSessionError(rpc.CodeSessionExists, ReasonSessionExists,
				"agent session is already open: "+sessionID)
		}
		other, isStarting := s.claudeStarts[sessionID]
		if !isStarting {
			done := make(chan struct{})
			s.claudeStarts[sessionID] = done
			s.mu.Unlock()
			return func() {
				s.mu.Lock()
				delete(s.claudeStarts, sessionID)
				s.mu.Unlock()
				close(done)
			}, nil
		}
		s.mu.Unlock()
		select {
		case <-other:
		case <-ctx.Done():
			return nil, toRPCError(ctx.Err())
		}
	}
}

func workspaceClosing(workspaceID string) error {
	return NewAgentSessionError(rpc.CodeSessionInactive, ReasonWorkspaceClosing, "workspace is closing: "+workspaceID)
}

// listClaudeSessions lists cwd's Claude Code sessions, terminal ones included:
// a chat can resume any of them.
func listClaudeSessions(cwd string) (AgentSessionListSessionsResult, error) {
	sessions, err := transcript.ListClaudeSessions(cwd)
	if err != nil {
		return AgentSessionListSessionsResult{}, toRPCError(err)
	}
	out := make([]AgentSessionSummary, 0, len(sessions))
	for _, found := range sessions {
		out = append(out, AgentSessionSummary{
			SessionID: found.SessionID, Timestamp: found.Timestamp, Name: found.Name,
			PreviewText: found.PreviewText, CWD: found.CWD, Agent: AgentClaude,
		})
	}
	return AgentSessionListSessionsResult{Sessions: out}, nil
}

// claudeRPCError maps a Claude session error to an agentSession error.
func claudeRPCError(err error) error {
	if mapped, ok := claudeControlError(err); ok {
		return mapped
	}
	switch {
	case err == nil:
		return nil
	case errors.Is(err, claudestream.ErrSessionClosed):
		return NewAgentSessionError(rpc.CodeSessionInactive, ReasonSessionStopping, err.Error())
	case errors.Is(err, claudestream.ErrAbortTimeout):
		return NewAgentSessionError(rpc.CodeServerError, ReasonAbortTimeout, err.Error())
	case errors.Is(err, claudestream.ErrEntryNotFound), errors.Is(err, claudestream.ErrUnknownPermissionMode),
		errors.Is(err, claudestream.ErrBackgroundCommandNotFound):
		return invalidParams(err.Error())
	case isSubagentNotFound(err):
		return NewAgentSessionError(rpc.CodeNotFound, ReasonSubagentNotFound, err.Error())
	default:
		return toRPCError(err)
	}
}
