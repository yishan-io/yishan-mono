package service

import (
	"context"
	"errors"
	"fmt"

	"yishan/apps/cli/internal/nativeagent/conversation"
	"yishan/apps/cli/internal/nativeagent/delegation"
	"yishan/apps/cli/internal/nativeagent/role"
	"yishan/apps/cli/internal/nativeagent/session"
	"yishan/apps/cli/internal/rpc"
)

// errNoSuchRun is a child session the parent's records do not name.
var errNoSuchRun = errors.New("the session has no subagent run with that child")

// OpenSubagent shows one of a parent's subagents on the calling connection.
// A child at work is attached; a finished one is opened from its transcript,
// idle, so its messages can be read. It stays open until it is stopped or
// its parent stops.
func (s *Service) OpenSubagent(
	ctx context.Context, connection *rpc.Connection, req AgentSessionOpenSubagentParams,
) (AgentSessionAttachResult, error) {
	if err := checkProtocol(req.Protocol); err != nil {
		return AgentSessionAttachResult{}, err
	}
	parent, err := s.lookup(req.SessionID)
	if err != nil {
		return AgentSessionAttachResult{}, err
	}
	if parent.claude != nil {
		return s.openClaudeSubagent(parent, req, connection)
	}
	if err := requireYs(parent, MethodAgentSessionOpenSubagent); err != nil {
		return AgentSessionAttachResult{}, err
	}
	if open, err := s.lookup(req.ChildSessionID); err == nil {
		return s.attachChild(open, req, connection), nil
	}
	run, err := s.findRun(ctx, parent, req.ChildSessionID)
	if err != nil {
		return AgentSessionAttachResult{}, err
	}
	if s.runner.Running(run.RunID) {
		// Queued: the run opens the child when it starts, and the view then.
		return AgentSessionAttachResult{}, invalidParams("the subagent has not started yet")
	}
	open, err := s.reopenChild(ctx, parent, run)
	if err != nil {
		return AgentSessionAttachResult{}, toRPCError(err)
	}
	return s.attachChild(open, req, connection), nil
}

func (s *Service) attachChild(
	open *openSession, req AgentSessionOpenSubagentParams, connection *rpc.Connection,
) AgentSessionAttachResult {
	s.reassign(open, req.TabID, "")
	// The view loads the child's messages, then takes only newer events.
	_, _, seq := open.events.bind(sinkOf(connection), open.events.last())
	return AgentSessionAttachResult{Snapshot: open.snapshot(req.ChildSessionID, seq), IsReplayComplete: true}
}

// findRun is the parent's newest run in a child session: a continued child
// has several.
func (s *Service) findRun(ctx context.Context, parent *openSession, childID string) (delegation.Run, error) {
	runs, err := delegation.Runs(ctx, parent.session, s.runner.Running)
	if err != nil {
		return delegation.Run{}, toRPCError(err)
	}
	for i := len(runs) - 1; i >= 0; i-- {
		if runs[i].ChildSessionID == childID {
			return runs[i], nil
		}
	}
	return delegation.Run{}, NewAgentSessionError(
		rpc.CodeNotFound, ReasonSubagentNotFound, fmt.Sprintf("%v: %s", errNoSuchRun, childID),
	)
}

// reopenChild opens a finished child from its transcript and tracks it.
func (s *Service) reopenChild(ctx context.Context, parent *openSession, run delegation.Run) (*openSession, error) {
	child := &session.Child{ParentID: parent.session.ID(), ParentCWD: parent.session.State().CWD, Role: run.Role}
	if found, err := s.deps.Agent.Roles().Get(run.Role); err == nil {
		child.Prompt, child.ReadOnly = found.Prompt, found.Access == role.AccessRead
	}
	events := newEventLog(run.ChildSessionID, "", parent.workspaceID, nil)
	opened, err := s.deps.Agent.Open(ctx, session.OpenOptions{
		SessionID: run.ChildSessionID, CWD: run.CWD, Scope: parent.session.Scope(), Child: child,
	})
	if err != nil {
		events.close()
		return nil, err
	}
	open := &openSession{
		session: opened, workspaceID: parent.workspaceID, cwd: run.CWD, events: events,
		child: &childInfo{parentID: child.ParentID, runID: run.RunID, role: run.Role},
	}
	open.unsubscribe = opened.Subscribe(func(event conversation.Event) { events.append(toWireEvent(event)) })
	if !s.trackUnlessClosing(run.ChildSessionID, open) {
		opened.Stop()
		open.close("stopped")
		return nil, NewAgentSessionError(rpc.CodeSessionInactive, ReasonWorkspaceClosing,
			"workspace is closing: "+parent.workspaceID)
	}
	return open, nil
}

// stopIdleChildren stops the parent's children that no run drives: those
// opened for reading.
func (s *Service) stopIdleChildren(parentID string) {
	s.mu.Lock()
	var idle []*openSession
	for id, open := range s.sessions {
		if open.child != nil && open.child.parentID == parentID && !s.runner.Running(open.child.runID) {
			idle = append(idle, open)
			delete(s.sessions, id)
		}
	}
	s.mu.Unlock()
	for _, open := range idle {
		open.runtime().stop()
		open.close("stopped")
	}
}
