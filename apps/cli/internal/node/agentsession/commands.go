package agentsession

import (
	"context"
	"fmt"
	"strings"

	"yishan/apps/cli/internal/nativeagent/conversation"
	"yishan/apps/cli/internal/nativeagent/session"
	"yishan/apps/cli/internal/rpc"
)

// Start opens (or resumes) a session and binds it to the calling connection.
func (s *Service) Start(ctx context.Context, connection *rpc.Connection, req rpc.AgentSessionStartParams) (rpc.SessionSnapshot, error) {
	if err := validateStart(req); err != nil {
		return rpc.SessionSnapshot{}, err
	}
	if _, err := s.deps.Workspaces.GetWorkspace(req.WorkspaceID); err != nil {
		return rpc.SessionSnapshot{}, invalidParams(fmt.Sprintf("unknown workspace %s: %v", req.WorkspaceID, err))
	}
	if s.isClosing(req.WorkspaceID) {
		return rpc.SessionSnapshot{}, rpc.NewAgentSessionError(rpc.CodeSessionInactive, rpc.ReasonWorkspaceClosing, "workspace is closing: "+req.WorkspaceID)
	}
	events := newEventLog(req.SessionID, req.TabID, req.WorkspaceID, sinkOf(connection))
	port := newUIPort(events)
	opts := session.OpenOptions{SessionID: req.SessionID, CWD: req.CWD, ThinkingLevel: req.ThinkingLevel, UI: port}
	if req.Model != nil {
		opts.Model = session.ModelRef{Provider: req.Model.Provider, ID: req.Model.ID}
	}
	session, err := s.deps.Agent.Open(ctx, opts)
	if err != nil {
		events.close()
		return rpc.SessionSnapshot{}, toRPCError(err)
	}
	unsubscribe := session.Subscribe(func(event conversation.Event) { events.append(toWireEvent(event)) })
	open := &openSession{session: session, tabID: req.TabID, paneID: req.PaneID, workspaceID: req.WorkspaceID, cwd: req.CWD,
		events: events, ui: port, unsubscribe: unsubscribe}
	if !s.trackUnlessClosing(req.SessionID, open) {
		session.Stop()
		open.close("stopped")
		return rpc.SessionSnapshot{}, rpc.NewAgentSessionError(rpc.CodeSessionInactive, rpc.ReasonWorkspaceClosing, "workspace is closing: "+req.WorkspaceID)
	}
	return toSnapshot(req.SessionID, session.State()), nil
}

func checkProtocol(protocol int) error {
	if protocol < rpc.AgentSessionMinProtocol || protocol > rpc.AgentSessionProtocol {
		return rpc.NewAgentSessionError(rpc.CodeInvalidParams, rpc.ReasonProtocolMismatch,
			fmt.Sprintf("protocol %d is not supported (daemon speaks %d to %d)", protocol, rpc.AgentSessionMinProtocol, rpc.AgentSessionProtocol))
	}
	return nil
}

func validateStart(req rpc.AgentSessionStartParams) error {
	if err := checkProtocol(req.Protocol); err != nil {
		return err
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

// Stop ends a session; later calls for its id report SESSION_NOT_FOUND.
func (s *Service) Stop(_ context.Context, req rpc.AgentSessionRef) (rpc.AgentSessionStopResult, error) {
	open, err := s.lookup(req.SessionID)
	if err != nil {
		return rpc.AgentSessionStopResult{}, err
	}
	result := open.session.Stop()
	s.untrack(req.SessionID, open)
	open.close("stopped")
	return rpc.AgentSessionStopResult{Forced: result.Forced}, nil
}

// Prompt submits input and returns once it was accepted.
func (s *Service) Prompt(ctx context.Context, req rpc.AgentSessionPromptParams) (rpc.AgentSessionPromptResult, error) {
	open, err := s.lookup(req.SessionID)
	if err != nil {
		return rpc.AgentSessionPromptResult{}, err
	}
	delivery, ok := toDelivery(req.Delivery)
	if !ok {
		return rpc.AgentSessionPromptResult{}, invalidParams("unknown delivery: " + req.Delivery)
	}
	images := make([]session.Image, 0, len(req.Images))
	for _, image := range req.Images {
		images = append(images, session.Image{Data: image.Data, MimeType: image.MimeType})
	}
	disposition, err := open.session.Prompt(ctx, req.Text, session.PromptOptions{Delivery: delivery, Images: images})
	if err != nil {
		return rpc.AgentSessionPromptResult{}, toRPCError(err)
	}
	return rpc.AgentSessionPromptResult{Disposition: string(disposition)}, nil
}

// Abort interrupts the running turn; the session stays open.
func (s *Service) Abort(ctx context.Context, req rpc.AgentSessionRef) (rpc.AgentSessionEmptyResult, error) {
	open, err := s.lookup(req.SessionID)
	if err != nil {
		return rpc.AgentSessionEmptyResult{}, err
	}
	ctx, cancel := context.WithTimeout(ctx, abortTimeout)
	defer cancel()
	return rpc.AgentSessionEmptyResult{}, toRPCError(open.session.Abort(ctx))
}

// Compact runs manual compaction.
func (s *Service) Compact(ctx context.Context, req rpc.AgentSessionCompactParams) (rpc.CompactionResult, error) {
	open, err := s.lookup(req.SessionID)
	if err != nil {
		return rpc.CompactionResult{}, err
	}
	result, err := open.session.Compact(ctx, req.Instructions)
	if err != nil {
		return rpc.CompactionResult{}, toRPCError(err)
	}
	return rpc.CompactionResult{Summary: result.Summary, FirstKeptEntryID: result.FirstKeptEntryID, TokensBefore: result.TokensBefore}, nil
}

// GetState returns the session's snapshot.
func (s *Service) GetState(_ context.Context, req rpc.AgentSessionRef) (rpc.SessionSnapshot, error) {
	open, err := s.lookup(req.SessionID)
	if err != nil {
		return rpc.SessionSnapshot{}, err
	}
	return open.snapshot(req.SessionID, open.events.last()), nil
}

// SetModel switches the session's model.
func (s *Service) SetModel(_ context.Context, req rpc.AgentSessionSetModelParams) (rpc.AgentSessionSetModelResult, error) {
	open, err := s.lookup(req.SessionID)
	if err != nil {
		return rpc.AgentSessionSetModelResult{}, err
	}
	model, err := open.session.SetModel(session.ModelRef{Provider: req.Model.Provider, ID: req.Model.ID})
	if err != nil {
		return rpc.AgentSessionSetModelResult{}, toRPCError(err)
	}
	info := toModelInfo(model)
	open.events.append(rpc.ModelChangedEvent{Model: info}) // the SDK reports no model change of its own
	return rpc.AgentSessionSetModelResult{Model: info}, nil
}

// SetThinkingLevel sets the reasoning effort and returns the level in effect.
func (s *Service) SetThinkingLevel(_ context.Context, req rpc.AgentSessionSetThinkingLevelParams) (rpc.AgentSessionThinkingLevelResult, error) {
	open, err := s.lookup(req.SessionID)
	if err != nil {
		return rpc.AgentSessionThinkingLevelResult{}, err
	}
	level, err := open.session.SetThinkingLevel(req.Level)
	if err != nil {
		return rpc.AgentSessionThinkingLevelResult{}, toRPCError(err)
	}
	return rpc.AgentSessionThinkingLevelResult{Level: level}, nil
}

// GetStats returns the session's counts.
func (s *Service) GetStats(_ context.Context, req rpc.AgentSessionRef) (rpc.SessionStats, error) {
	open, err := s.lookup(req.SessionID)
	if err != nil {
		return rpc.SessionStats{}, err
	}
	return toStats(open.session.Stats()), nil
}

// RespondUI answers a pending question.
func (s *Service) RespondUI(_ context.Context, req rpc.AgentSessionRespondUIParams) (rpc.AgentSessionEmptyResult, error) {
	open, err := s.lookup(req.SessionID)
	if err != nil {
		return rpc.AgentSessionEmptyResult{}, err
	}
	if err := open.ui.respond(req.RequestID, toUIAnswer(req.Answer)); err != nil {
		return rpc.AgentSessionEmptyResult{}, rpc.NewAgentSessionError(rpc.CodeNotFound, rpc.ReasonUIRequestExpired, err.Error()+": "+req.RequestID)
	}
	return rpc.AgentSessionEmptyResult{}, nil
}

// Rename sets the session's display name.
func (s *Service) Rename(_ context.Context, req rpc.AgentSessionRenameParams) (rpc.AgentSessionEmptyResult, error) {
	open, err := s.lookup(req.SessionID)
	if err != nil {
		return rpc.AgentSessionEmptyResult{}, err
	}
	return rpc.AgentSessionEmptyResult{}, toRPCError(open.session.Rename(req.Title))
}
