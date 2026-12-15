package claudestream

import (
	"context"
	"errors"
)

// errReleased is the cause of an ask that an interrupt, a stop or the
// process's exit ended before the user answered.
var errReleased = errors.New("claude ask released")

// startAsk asks the user about a can_use_tool request on its own goroutine,
// so the reader goes on, and answers the CLI when the user does. The ask
// ends when the user answers, the CLI withdraws it, or the session releases
// it (interrupt, stop, exit); the port returns once its context ends.
func (s *Session) startAsk(proc *process, requestID string, req canUseTool) {
	ctx, cancel := context.WithCancelCause(context.Background())
	s.mu.Lock()
	if s.stopped || s.proc != proc {
		s.mu.Unlock()
		cancel(errReleased)
		return
	}
	s.asks[requestID] = cancel
	s.mu.Unlock()
	go func() {
		defer s.forgetAsk(requestID, cancel)
		reply := s.answerToolUse(ctx, req)
		if reply == nil {
			return // withdrawn: the CLI waits for no answer
		}
		logRefusal(s.opts.SessionID, proc.respond(requestID, reply))
	}()
}

// answerToolUse denies, in a read-only session, every call but a question
// for the user; see the package function otherwise.
func (s *Session) answerToolUse(ctx context.Context, req canUseTool) map[string]any {
	if s.opts.ReadOnly && !req.isQuestion() {
		return denial(readOnlyMessage)
	}
	return answerToolUse(ctx, s.opts.UI, req)
}

// withdrawAsk ends an ask the CLI cancelled with control_cancel_request.
func (s *Session) withdrawAsk(requestID string) {
	s.mu.Lock()
	cancel, ok := s.asks[requestID]
	delete(s.asks, requestID)
	s.mu.Unlock()
	if ok {
		cancel(errWithdrawn)
	}
}

// releaseAsksLocked ends every ask still waiting for the user.
func (s *Session) releaseAsksLocked() {
	for id, cancel := range s.asks {
		cancel(errReleased)
		delete(s.asks, id)
	}
}

func (s *Session) forgetAsk(requestID string, cancel context.CancelCauseFunc) {
	s.mu.Lock()
	delete(s.asks, requestID)
	s.mu.Unlock()
	cancel(nil)
}
