package service

import "context"

// ChatAnswering reports an open chat whose agent is answering: its points
// wait until it stops.
func (s *Service) ChatAnswering(sessionID string) bool {
	snapshot, err := s.GetState(context.Background(), AgentSessionRef{SessionID: sessionID})
	return err == nil && snapshot.IsStreaming
}
