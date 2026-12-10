package service

import (
	"context"
	"fmt"
	"strings"

	"yishan/apps/cli/internal/nativeagent/conversation"
	"yishan/apps/cli/internal/nativeagent/delegation"
	"yishan/apps/cli/internal/nativeagent/scope"
	"yishan/apps/cli/internal/nativeagent/session"
	"yishan/apps/cli/internal/rpc"
)

// Start opens (or resumes) a session and binds it to the calling connection.
func (s *Service) Start(
	ctx context.Context,
	connection *rpc.Connection,
	req AgentSessionStartParams,
) (SessionSnapshot, error) {
	if err := validateStart(req); err != nil {
		return SessionSnapshot{}, err
	}
	if req.Agent == AgentClaude {
		return s.startClaude(ctx, connection, req)
	}
	ws, err := s.deps.Workspaces.GetWorkspace(req.WorkspaceID)
	if err != nil {
		return SessionSnapshot{}, invalidParams(fmt.Sprintf("unknown workspace %s: %v", req.WorkspaceID, err))
	}
	if s.isClosing(req.WorkspaceID) {
		return SessionSnapshot{}, NewAgentSessionError(
			rpc.CodeSessionInactive,
			ReasonWorkspaceClosing,
			"workspace is closing: "+req.WorkspaceID,
		)
	}
	events := newEventLog(req.SessionID, req.TabID, req.WorkspaceID, sinkOf(connection))
	if s.deps.Activity != nil {
		events.observe(newRunWatcher(s.deps.Activity, "").observe)
	}
	port := newUIPort(events)
	opts := session.OpenOptions{
		SessionID: req.SessionID, CWD: req.CWD, ThinkingLevel: req.ThinkingLevel, UI: port,
		Scope:          scope.Scope{WorkspaceID: ws.ID, ProjectID: ws.ProjectID},
		SelfExtensions: s.runner.Extensions,
	}
	if req.Model != nil {
		opts.Model = session.ModelRef{Provider: req.Model.Provider, ID: req.Model.ID}
	}
	session, err := s.deps.Agent.Open(ctx, opts)
	if err != nil {
		events.close()
		return SessionSnapshot{}, toRPCError(err)
	}
	unsubscribe := session.Subscribe(func(event conversation.Event) { events.append(toWireEvent(event)) })
	open := &openSession{
		session:     session,
		tabID:       req.TabID,
		paneID:      req.PaneID,
		workspaceID: req.WorkspaceID,
		cwd:         req.CWD,
		events:      events,
		ui:          port,
		unsubscribe: unsubscribe,
	}
	if !s.trackUnlessClosing(req.SessionID, open) {
		session.Stop()
		open.close("stopped")
		return SessionSnapshot{}, NewAgentSessionError(
			rpc.CodeSessionInactive,
			ReasonWorkspaceClosing,
			"workspace is closing: "+req.WorkspaceID,
		)
	}
	return toSnapshot(req.SessionID, session.State()), nil
}

func checkProtocol(protocol int) error {
	if protocol < AgentSessionMinProtocol || protocol > AgentSessionProtocol {
		return NewAgentSessionError(
			rpc.CodeInvalidParams,
			ReasonProtocolMismatch,
			fmt.Sprintf(
				"protocol %d is not supported (daemon speaks %d to %d)",
				protocol,
				AgentSessionMinProtocol,
				AgentSessionProtocol,
			),
		)
	}
	return nil
}

func validateStart(req AgentSessionStartParams) error {
	if err := checkProtocol(req.Protocol); err != nil {
		return err
	}
	if req.Agent != "" && req.Agent != AgentYs && req.Agent != AgentClaude {
		return invalidParams("unknown agent: " + req.Agent)
	}
	required := []struct{ field, value string }{
		{"sessionId", req.SessionID}, {"tabId", req.TabID}, {"workspaceId", req.WorkspaceID}, {"cwd", req.CWD},
	}
	for _, r := range required {
		if strings.TrimSpace(r.value) == "" {
			return invalidParams(r.field + " is required")
		}
	}
	return nil
}

// Stop ends a session; later calls for its id report SESSION_NOT_FOUND. A
// parent's subagents stop first; a subagent's session stops its run.
func (s *Service) Stop(_ context.Context, req AgentSessionRef) (AgentSessionStopResult, error) {
	open, err := s.lookup(req.SessionID)
	if err != nil {
		return AgentSessionStopResult{}, err
	}
	if open.child != nil {
		return s.stopChild(req.SessionID, open)
	}
	if open.scheduled == scheduledRun {
		// The viewer lets go; the run goes on and stops its session itself.
		open.events.bind(nil, open.events.last())
		return AgentSessionStopResult{}, nil
	}
	s.runner.StopParent(req.SessionID, delegation.CauseParentClosed)
	s.stopIdleChildren(req.SessionID)
	forced := open.runtime().stop()
	s.untrack(req.SessionID, open)
	open.close("stopped")
	return AgentSessionStopResult{Forced: forced}, nil
}

// Prompt submits input and returns once it was accepted.
func (s *Service) Prompt(ctx context.Context, req AgentSessionPromptParams) (AgentSessionPromptResult, error) {
	open, err := s.lookup(req.SessionID)
	if err != nil {
		return AgentSessionPromptResult{}, err
	}
	if open.child != nil && !s.runner.Running(open.child.runID) {
		return AgentSessionPromptResult{}, invalidParams("the subagent's run is over")
	}
	if open.scheduled != notScheduled {
		return AgentSessionPromptResult{}, invalidParams("a scheduled job's session is read-only")
	}
	disposition, err := open.runtime().prompt(ctx, req)
	if err != nil {
		return AgentSessionPromptResult{}, err
	}
	return AgentSessionPromptResult{Disposition: disposition}, nil
}

// Abort interrupts the running turn; the session stays open.
func (s *Service) Abort(ctx context.Context, req AgentSessionRef) (AgentSessionEmptyResult, error) {
	open, err := s.lookup(req.SessionID)
	if err != nil {
		return AgentSessionEmptyResult{}, err
	}
	ctx, cancel := context.WithTimeout(ctx, abortTimeout)
	defer cancel()
	return AgentSessionEmptyResult{}, open.runtime().abort(ctx)
}

// Compact runs manual compaction.
func (s *Service) Compact(ctx context.Context, req AgentSessionCompactParams) (CompactionResult, error) {
	open, err := s.lookup(req.SessionID)
	if err != nil {
		return CompactionResult{}, err
	}
	if err := requireYs(open, MethodAgentSessionCompact); err != nil {
		return CompactionResult{}, err
	}
	result, err := open.session.Compact(ctx, req.Instructions)
	if err != nil {
		return CompactionResult{}, toRPCError(err)
	}
	return CompactionResult{
		Summary:          result.Summary,
		FirstKeptEntryID: result.FirstKeptEntryID,
		TokensBefore:     result.TokensBefore,
	}, nil
}

// GetState returns the session's snapshot.
func (s *Service) GetState(_ context.Context, req AgentSessionRef) (SessionSnapshot, error) {
	open, err := s.lookup(req.SessionID)
	if err != nil {
		return SessionSnapshot{}, err
	}
	return open.snapshot(req.SessionID, open.events.last()), nil
}

// SetModel switches the session's model.
func (s *Service) SetModel(_ context.Context, req AgentSessionSetModelParams) (AgentSessionSetModelResult, error) {
	open, err := s.lookup(req.SessionID)
	if err != nil {
		return AgentSessionSetModelResult{}, err
	}
	if err := requireYs(open, MethodAgentSessionSetModel); err != nil {
		return AgentSessionSetModelResult{}, err
	}
	model, err := open.session.SetModel(session.ModelRef{Provider: req.Model.Provider, ID: req.Model.ID})
	if err != nil {
		return AgentSessionSetModelResult{}, toRPCError(err)
	}
	info := toModelInfo(model)
	open.events.append(ModelChangedEvent{Model: info}) // the SDK reports no model change of its own
	return AgentSessionSetModelResult{Model: info}, nil
}

// SetThinkingLevel sets the reasoning effort and returns the level in effect.
func (s *Service) SetThinkingLevel(
	_ context.Context,
	req AgentSessionSetThinkingLevelParams,
) (AgentSessionThinkingLevelResult, error) {
	open, err := s.lookup(req.SessionID)
	if err != nil {
		return AgentSessionThinkingLevelResult{}, err
	}
	if err := requireYs(open, MethodAgentSessionSetThinkingLevel); err != nil {
		return AgentSessionThinkingLevelResult{}, err
	}
	level, err := open.session.SetThinkingLevel(req.Level)
	if err != nil {
		return AgentSessionThinkingLevelResult{}, toRPCError(err)
	}
	return AgentSessionThinkingLevelResult{Level: level}, nil
}

// SetPermissionMode switches a Claude Code session's permission mode.
func (s *Service) SetPermissionMode(
	ctx context.Context,
	req AgentSessionSetPermissionModeParams,
) (AgentSessionPermissionModeResult, error) {
	open, err := s.lookup(req.SessionID)
	if err != nil {
		return AgentSessionPermissionModeResult{}, err
	}
	if open.claude == nil {
		return AgentSessionPermissionModeResult{}, NewAgentSessionError(rpc.CodeInvalidRequest, ReasonUnsupported,
			MethodAgentSessionSetPermissionMode+" is only supported in a Claude Code session")
	}
	mode, err := open.claude.SetPermissionMode(ctx, req.Mode)
	if err != nil {
		return AgentSessionPermissionModeResult{}, claudeRPCError(err)
	}
	return AgentSessionPermissionModeResult{Mode: mode}, nil
}

// GetStats returns the session's counts.
func (s *Service) GetStats(_ context.Context, req AgentSessionRef) (SessionStats, error) {
	open, err := s.lookup(req.SessionID)
	if err != nil {
		return SessionStats{}, err
	}
	return open.runtime().stats(), nil
}

// RespondUI answers a pending question.
func (s *Service) RespondUI(_ context.Context, req AgentSessionRespondUIParams) (AgentSessionEmptyResult, error) {
	open, err := s.lookup(req.SessionID)
	if err != nil {
		return AgentSessionEmptyResult{}, err
	}
	if open.ui == nil {
		return AgentSessionEmptyResult{}, NewAgentSessionError(rpc.CodeNotFound, ReasonUIRequestExpired,
			"no question is waiting: "+req.RequestID)
	}
	if err := open.ui.respond(req.RequestID, toUIAnswer(req.Answer)); err != nil {
		return AgentSessionEmptyResult{}, NewAgentSessionError(
			rpc.CodeNotFound,
			ReasonUIRequestExpired,
			err.Error()+": "+req.RequestID,
		)
	}
	return AgentSessionEmptyResult{}, nil
}

// Rename sets the session's display name.
func (s *Service) Rename(_ context.Context, req AgentSessionRenameParams) (AgentSessionEmptyResult, error) {
	open, err := s.lookup(req.SessionID)
	if err != nil {
		return AgentSessionEmptyResult{}, err
	}
	if err := requireYs(open, MethodAgentSessionRename); err != nil {
		return AgentSessionEmptyResult{}, err
	}
	return AgentSessionEmptyResult{}, toRPCError(open.session.Rename(req.Title))
}
