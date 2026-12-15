package service

import (
	"context"

	"yishan/apps/cli/internal/rpc"
)

// Attach binds the calling connection to an open session and returns the
// events after AfterSeq. When some were already dropped the replay is incomplete
// and empty; the client resyncs with getMessages. The connection receives every later event.
func (s *Service) Attach(
	_ context.Context,
	connection *rpc.Connection,
	req AgentSessionAttachParams,
) (AgentSessionAttachResult, error) {
	if err := checkProtocol(req.Protocol); err != nil {
		return AgentSessionAttachResult{}, err
	}
	open, err := s.lookup(req.SessionID)
	if err != nil {
		return AgentSessionAttachResult{}, err
	}
	s.reassign(open, req.TabID, req.WorkspaceID)
	var afterSeq uint64
	if req.AfterSeq != nil {
		afterSeq = *req.AfterSeq
	}
	replay, complete, last := open.events.bind(sinkOf(connection), afterSeq)
	snapshot := open.snapshot(req.SessionID, last)
	if !complete {
		replay = nil
	}
	return AgentSessionAttachResult{Snapshot: snapshot, Replay: replay, IsReplayComplete: complete}, nil
}

// reassign moves a session to another tab or workspace when the attach names one.
func (s *Service) reassign(open *openSession, tabID, workspaceID string) {
	s.mu.Lock()
	if tabID != "" {
		open.tabID = tabID
	}
	if workspaceID != "" {
		open.workspaceID = workspaceID
	}
	s.mu.Unlock()
	open.events.setOwner(tabID, workspaceID)
}

// GetMessages pages the transcript backwards from BeforeEntryID.
func (s *Service) GetMessages(
	ctx context.Context,
	req AgentSessionGetMessagesParams,
) (AgentSessionGetMessagesResult, error) {
	open, err := s.lookup(req.SessionID)
	if err != nil {
		return AgentSessionGetMessagesResult{}, err
	}
	page, err := open.runtime().messages(ctx, req.BeforeEntryID, req.Limit)
	if err != nil {
		return AgentSessionGetMessagesResult{}, err
	}
	messages := make([]SessionMessage, 0, len(page.Messages))
	for _, message := range page.Messages {
		messages = append(messages, toWireMessage(message))
	}
	result := AgentSessionGetMessagesResult{Messages: messages, HasMore: page.HasMore}
	switch {
	case req.BeforeEntryID != "" || open.child != nil:
	case open.claude != nil:
		if result.Subagents, err = claudeSubagentRuns(open.claude); err != nil {
			return AgentSessionGetMessagesResult{}, err
		}
		if result.BackgroundCommands, err = claudeBackgroundCommands(open.claude); err != nil {
			return AgentSessionGetMessagesResult{}, err
		}
	default:
		if result.Subagents, err = s.subagentRuns(ctx, open); err != nil {
			return AgentSessionGetMessagesResult{}, toRPCError(err)
		}
	}
	return result, nil
}
