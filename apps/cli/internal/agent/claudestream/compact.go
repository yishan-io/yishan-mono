package claudestream

import (
	"context"
	"errors"
	"strings"

	"yishan/apps/cli/internal/nativeagent/conversation"
)

// ErrBusy reports a compaction asked for while a turn or another compaction runs.
var ErrBusy = errors.New("claude is busy; wait for the turn to end")

// Compact sends /compact with optional instructions and waits until the
// compaction ends. Its events come as compaction_start and compaction_end.
func (s *Session) Compact(ctx context.Context, instructions string) (conversation.CompactionResult, error) {
	s.deliverMu.Lock()
	s.mu.Lock()
	if s.stopped {
		s.mu.Unlock()
		s.deliverMu.Unlock()
		return conversation.CompactionResult{}, ErrSessionClosed
	}
	if s.translator.Busy() {
		s.mu.Unlock()
		s.deliverMu.Unlock()
		return conversation.CompactionResult{}, ErrBusy
	}
	if err := s.ensureProcessLocked(ctx); err != nil {
		s.mu.Unlock()
		s.deliverMu.Unlock()
		return conversation.CompactionResult{}, err
	}
	s.translator.MarkCompacting()
	s.stopIdleLocked()
	proc, done := s.proc, make(chan conversation.EventCompactionEnd, 1)
	s.compacted = done
	s.mu.Unlock()
	s.deliverMu.Unlock()
	text := strings.TrimSpace("/compact " + strings.TrimSpace(instructions))
	if err := proc.send(map[string]any{
		"type": "user", "message": map[string]any{"role": "user", "content": text},
		"parent_tool_use_id": nil, "session_id": "",
	}); err != nil {
		return conversation.CompactionResult{}, err
	}
	select {
	case end := <-done:
		if end.ErrorMessage != "" {
			return conversation.CompactionResult{}, errors.New(end.ErrorMessage)
		}
		if end.Result == nil {
			return conversation.CompactionResult{}, nil
		}
		return *end.Result, nil
	case <-ctx.Done():
		return conversation.CompactionResult{}, ctx.Err()
	}
}

// compactionEndedLocked returns what hands a requested compaction's end to
// Compact; the channel has room for it.
func (s *Session) compactionEndedLocked(end conversation.EventCompactionEnd) func() {
	done := s.compacted
	if done == nil || end.Reason != "manual" {
		return func() {}
	}
	s.compacted = nil
	return func() { done <- end }
}
