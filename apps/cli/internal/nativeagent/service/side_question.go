package service

import (
	"context"
	"errors"
	"fmt"

	"yishan/apps/cli/internal/agent/claudestream"
	"yishan/apps/cli/internal/agent/sidequestion"
	"yishan/apps/cli/internal/nativeagent/session"
	"yishan/apps/cli/internal/rpc"
)

// The service is how open chats answer side questions.
var _ sidequestion.Chats = (*Service)(nil)

// SideQuestionWorkspace returns the workspace of an open chat that can answer
// side questions.
func (s *Service) SideQuestionWorkspace(sessionID string) (string, error) {
	open, err := s.lookup(sessionID)
	if err != nil {
		return "", err
	}
	if !open.answersSideQuestions() {
		return "", sideQuestionUnsupported()
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	return open.workspaceID, nil
}

// AnswerSideQuestion asks the chat's agent.
func (s *Service) AnswerSideQuestion(
	ctx context.Context, sessionID, question string, earlier []sidequestion.Answered, onText func(string),
) (string, error) {
	open, err := s.lookup(sessionID)
	if err != nil {
		return "", fmt.Errorf("%w: %w", sidequestion.ErrInterrupted, err)
	}
	return open.runtime().sideQuestion(ctx, question, earlier, onText)
}

// answersSideQuestions reports whether the session is a chat of the user: a
// subagent's or an automation's session is only shown to be read.
func (o *openSession) answersSideQuestions() bool {
	return o.claude != nil || o.session != nil && o.child == nil && o.scheduled == notScheduled
}

func sideQuestionUnsupported() error {
	return NewAgentSessionError(rpc.CodeInvalidRequest, ReasonUnsupported, sidequestion.ErrUnsupported.Error())
}

// Claude Code tells the answer only once it is complete.
func (r claudeRuntime) sideQuestion(
	ctx context.Context, question string, earlier []sidequestion.Answered, _ func(string),
) (string, error) {
	history := make([]claudestream.SideExchange, 0, len(earlier))
	for _, exchange := range earlier {
		history = append(history, claudestream.SideExchange{Question: exchange.Question, Response: exchange.Answer})
	}
	answer, err := r.s.SideQuestion(ctx, question, history)
	switch {
	case errors.Is(err, claudestream.ErrSideQuestionUnsupported):
		return "", fmt.Errorf("%w: %w", sidequestion.ErrUnsupported, err)
	case errors.Is(err, claudestream.ErrSideQuestionInterrupted), errors.Is(err, claudestream.ErrSessionClosed):
		return "", fmt.Errorf("%w: %w", sidequestion.ErrInterrupted, err)
	}
	return answer, err
}

func (r claudeChildRuntime) sideQuestion(
	context.Context, string, []sidequestion.Answered, func(string),
) (string, error) {
	return "", sidequestion.ErrUnsupported
}

func (r ysRuntime) sideQuestion(
	ctx context.Context, question string, earlier []sidequestion.Answered, onText func(string),
) (string, error) {
	history := make([]session.SideExchange, 0, len(earlier))
	for _, exchange := range earlier {
		history = append(history, session.SideExchange{Question: exchange.Question, Answer: exchange.Answer})
	}
	answer, err := r.s.SideQuestion(ctx, question, history, onText)
	if errors.Is(err, session.ErrSessionClosed) {
		return "", fmt.Errorf("%w: %w", sidequestion.ErrInterrupted, err)
	}
	return answer, err
}
