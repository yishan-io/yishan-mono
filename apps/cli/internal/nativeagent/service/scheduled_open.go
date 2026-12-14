package service

import (
	"context"

	"yishan/apps/cli/internal/nativeagent/conversation"
	"yishan/apps/cli/internal/nativeagent/scope"
	"yishan/apps/cli/internal/nativeagent/session"
	"yishan/apps/cli/internal/rpc"
)

// OpenScheduled shows a scheduled job run's session on the calling
// connection. A run still going is attached; a finished one is opened from
// its transcript, idle, until the viewer stops it. Neither takes a prompt.
func (s *Service) OpenScheduled(
	ctx context.Context, connection *rpc.Connection, req AgentSessionOpenScheduledParams,
) (AgentSessionAttachResult, error) {
	if err := checkProtocol(req.Protocol); err != nil {
		return AgentSessionAttachResult{}, err
	}
	if req.SessionID == "" || req.CWD == "" || req.WorkspaceID == "" {
		return AgentSessionAttachResult{}, invalidParams("sessionId, workspaceId and cwd are required")
	}
	open, err := s.lookup(req.SessionID)
	if err == nil && open.scheduled == notScheduled {
		return AgentSessionAttachResult{}, invalidParams("not an automation run's session: " + req.SessionID)
	}
	if err != nil {
		if open, err = s.reopenScheduled(ctx, req); err != nil {
			return AgentSessionAttachResult{}, err
		}
	}
	s.reassign(open, req.TabID, "")
	_, _, seq := open.events.bind(sinkOf(connection), open.events.last())
	return AgentSessionAttachResult{Snapshot: open.snapshot(req.SessionID, seq), IsReplayComplete: true}, nil
}

// reopenScheduled opens a finished run's session from its transcript and
// tracks it. It never creates a session: a run without a transcript is not
// found.
func (s *Service) reopenScheduled(ctx context.Context, req AgentSessionOpenScheduledParams) (*openSession, error) {
	transcript, err := s.deps.Agent.ScheduledTranscript(req.CWD, req.SessionID)
	if err != nil {
		return nil, toRPCError(err)
	}
	if transcript == "" {
		return nil, sessionNotFound(req.SessionID)
	}
	ws, err := s.deps.Workspaces.GetWorkspace(req.WorkspaceID)
	if err != nil {
		return nil, invalidParams("unknown workspace " + req.WorkspaceID + ": " + err.Error())
	}
	opened, err := s.deps.Agent.Open(ctx, session.OpenOptions{
		SessionID: req.SessionID, CWD: req.CWD, Scheduled: true,
		Scope: scope.Scope{WorkspaceID: ws.ID, ProjectID: ws.ProjectID, WorkspacePath: ws.Path},
	})
	if err != nil {
		return nil, toRPCError(err)
	}
	events := newEventLog(req.SessionID, req.TabID, req.WorkspaceID, nil)
	open := &openSession{
		session: opened, tabID: req.TabID, workspaceID: req.WorkspaceID, cwd: req.CWD, events: events,
		scheduled: scheduledView,
	}
	open.unsubscribe = opened.Subscribe(func(event conversation.Event) { events.append(toWireEvent(event)) })
	if !s.trackUnlessClosing(req.SessionID, open) {
		opened.Stop()
		open.close("stopped")
		return nil, NewAgentSessionError(rpc.CodeSessionInactive, ReasonWorkspaceClosing,
			"workspace is closing: "+req.WorkspaceID)
	}
	return open, nil
}
