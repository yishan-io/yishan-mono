package agentsession

import (
	"context"

	"yishan/apps/cli/internal/rpc"
)

// Attach binds the calling connection to an open session and returns the
// events after AfterSeq. A nil replay means some were already dropped; the
// client resyncs with getMessages. The connection receives every later event.
func (s *Service) Attach(_ context.Context, connection *rpc.Connection, req rpc.AgentSessionAttachParams) (rpc.AgentSessionAttachResult, error) {
	if err := checkProtocol(req.Protocol); err != nil {
		return rpc.AgentSessionAttachResult{}, err
	}
	open, err := s.lookup(req.SessionID)
	if err != nil {
		return rpc.AgentSessionAttachResult{}, err
	}
	s.reassign(open, req.TabID, req.WorkspaceID)
	var afterSeq uint64
	if req.AfterSeq != nil {
		afterSeq = *req.AfterSeq
	}
	replay, complete, last := open.events.bind(sinkOf(connection), afterSeq)
	snapshot := toSnapshot(req.SessionID, open.session.State())
	snapshot.Seq = last
	if !complete {
		replay = nil
	}
	return rpc.AgentSessionAttachResult{Snapshot: snapshot, Replay: replay}, nil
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
func (s *Service) GetMessages(ctx context.Context, req rpc.AgentSessionGetMessagesParams) (rpc.AgentSessionGetMessagesResult, error) {
	open, err := s.lookup(req.SessionID)
	if err != nil {
		return rpc.AgentSessionGetMessagesResult{}, err
	}
	page, err := open.session.Messages(ctx, req.BeforeEntryID, req.Limit)
	if err != nil {
		return rpc.AgentSessionGetMessagesResult{}, toRPCError(err)
	}
	messages := make([]rpc.SessionMessage, 0, len(page.Messages))
	for _, message := range page.Messages {
		messages = append(messages, toWireMessage(message))
	}
	return rpc.AgentSessionGetMessagesResult{Messages: messages, HasMore: page.HasMore}, nil
}
