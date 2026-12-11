package claudestream

import (
	"context"
	"encoding/json"
	"fmt"
)

// AccountUsage asks the running process for the account's subscription usage
// and returns the answer as Claude Code gave it. It calls no model. It starts
// no process: an idle session has nothing new to report.
func (s *Session) AccountUsage(ctx context.Context) (json.RawMessage, error) {
	s.mu.Lock()
	proc := s.proc
	s.mu.Unlock()
	if proc == nil {
		return nil, errProcessExited
	}
	answer, err := proc.request(ctx, map[string]any{"subtype": "get_usage"})
	if err != nil {
		return nil, fmt.Errorf("get claude usage: %w", err)
	}
	return answer, nil
}
