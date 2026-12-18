package service

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"yishan/apps/cli/internal/nativeagent/conversation"
	"yishan/apps/cli/internal/nativeagent/delegation"
	"yishan/apps/cli/internal/nativeagent/scope"
	"yishan/apps/cli/internal/nativeagent/session"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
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
	suggester := &promptSuggester{enabled: s.deps.PromptSuggestions, events: events, ui: port}
	events.observe(suggester.observe)
	session, err := s.deps.Agent.Open(ctx, s.openOptions(req, ws, port))
	if err != nil {
		events.close()
		return SessionSnapshot{}, toRPCError(err)
	}
	suggester.suggest = session.SuggestPrompt
	unsubscribe := session.Subscribe(func(event conversation.Event) { events.append(toWireEvent(event)) })
	unsubscribe = withSuggesterClosed(unsubscribe, suggester)
	open := &openSession{
		session:     session,
		tabID:       req.TabID,
		paneID:      req.PaneID,
		workspaceID: req.WorkspaceID,
		cwd:         req.CWD,
		events:      events,
		ui:          port,
		unsubscribe: unsubscribe,
		readOnly:    req.ReadOnly,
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
	snapshot := toSnapshot(req.SessionID, session.State())
	snapshot.ReadOnly = req.ReadOnly
	return snapshot, nil
}

// openOptions open a ys session for req in ws; a read-only one gets only the
// tools that read and search.
func (s *Service) openOptions(req AgentSessionStartParams, ws workspace.Workspace, port *uiPort) session.OpenOptions {
	opts := session.OpenOptions{
		SessionID: req.SessionID, CWD: req.CWD, ThinkingLevel: req.ThinkingLevel, UI: port,
		Scope:          scope.Scope{WorkspaceID: ws.ID, ProjectID: ws.ProjectID, WorkspacePath: ws.Path},
		SelfExtensions: s.runner.Extensions,
	}
	if req.ReadOnly {
		opts.Tools = session.ReadOnlyTools()
	}
	if req.Model != nil {
		opts.Model = session.ModelRef{Provider: req.Model.Provider, ID: req.Model.ID}
	}
	return opts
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
		return AgentSessionPromptResult{}, invalidParams("an automation run's session is read-only")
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
	return open.runtime().compact(ctx, req.Instructions)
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
func (s *Service) SetModel(ctx context.Context, req AgentSessionSetModelParams) (AgentSessionSetModelResult, error) {
	open, err := s.lookup(req.SessionID)
	if err != nil {
		return AgentSessionSetModelResult{}, err
	}
	info, err := open.runtime().setModel(ctx, req.Model)
	if err != nil {
		return AgentSessionSetModelResult{}, err
	}
	open.events.append(ModelChangedEvent{Model: info}) // neither agent reports a model change of its own
	return AgentSessionSetModelResult{Model: info}, nil
}

// SetThinkingLevel sets the reasoning effort and returns the level in effect.
func (s *Service) SetThinkingLevel(
	ctx context.Context,
	req AgentSessionSetThinkingLevelParams,
) (AgentSessionThinkingLevelResult, error) {
	open, err := s.lookup(req.SessionID)
	if err != nil {
		return AgentSessionThinkingLevelResult{}, err
	}
	level, err := open.runtime().setThinkingLevel(ctx, req.Level)
	if err != nil {
		return AgentSessionThinkingLevelResult{}, err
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

// RespondUI answers a pending request: one question, or a set of them.
func (s *Service) RespondUI(_ context.Context, req AgentSessionRespondUIParams) (AgentSessionEmptyResult, error) {
	open, err := s.lookup(req.SessionID)
	if err != nil {
		return AgentSessionEmptyResult{}, err
	}
	if open.ui == nil {
		return AgentSessionEmptyResult{}, NewAgentSessionError(rpc.CodeNotFound, ReasonUIRequestExpired,
			"no question is waiting: "+req.RequestID)
	}
	err = open.ui.respond(req.RequestID, toUIAnswers(req))
	if errors.Is(err, errUIAnswersIncomplete) {
		return AgentSessionEmptyResult{}, invalidParams(err.Error())
	}
	if err != nil {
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
