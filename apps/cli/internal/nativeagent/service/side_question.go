package service

import (
	"context"
	"errors"
	"fmt"

	"yishan/apps/cli/internal/agent/claudestream"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/sidequestion"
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
	if open.claude == nil {
		return "", sideQuestionUnsupported()
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	return open.workspaceID, nil
}

// AnswerSideQuestion asks the chat's agent.
func (s *Service) AnswerSideQuestion(
	ctx context.Context, sessionID, question string, earlier []sidequestion.Answered,
) (string, error) {
	open, err := s.lookup(sessionID)
	if err != nil {
		return "", fmt.Errorf("%w: %w", sidequestion.ErrInterrupted, err)
	}
	return open.runtime().sideQuestion(ctx, question, earlier)
}

func sideQuestionUnsupported() error {
	return NewAgentSessionError(rpc.CodeInvalidRequest, ReasonUnsupported, sidequestion.ErrUnsupported.Error())
}

func (r claudeRuntime) sideQuestion(
	ctx context.Context, question string, earlier []sidequestion.Answered,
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

func (r claudeChildRuntime) sideQuestion(context.Context, string, []sidequestion.Answered) (string, error) {
	return "", sidequestion.ErrUnsupported
}

func (r ysRuntime) sideQuestion(context.Context, string, []sidequestion.Answered) (string, error) {
	return "", sidequestion.ErrUnsupported
}
