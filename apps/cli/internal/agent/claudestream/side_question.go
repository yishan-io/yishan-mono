package claudestream

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
)

// The error codes of a refused side_question request.
const (
	codeSideQuestionCancelled = "side_question_cancelled"
	codeUnsupportedRequest    = "unsupported_request"
)

var (
	// ErrSideQuestionUnsupported reports a Claude Code too old for side questions.
	ErrSideQuestionUnsupported = errors.New("this Claude Code version does not support side questions")
	// ErrSideQuestionInterrupted reports a process that ended before it answered.
	ErrSideQuestionInterrupted = errors.New("claude ended before it answered the side question")
	// ErrNoSideAnswer reports a side question the model did not answer; its
	// wrapper says why, in the CLI's words.
	ErrNoSideAnswer = errors.New("claude gave no answer")
)

// SideExchange is an earlier side question and its answer. The CLI does not
// remember side questions, so a follow-up carries them.
type SideExchange struct {
	Question string `json:"question"`
	Response string `json:"response"`
}

// SideQuestion asks the model about the conversation as it is now and returns
// its answer. The conversation never learns about it: it starts no turn, and
// works while one runs. The model sees the whole conversation but has no
// tools. Ending ctx cancels the question.
func (s *Session) SideQuestion(ctx context.Context, question string, history []SideExchange) (string, error) {
	s.mu.Lock()
	if s.stopped {
		s.mu.Unlock()
		return "", ErrSessionClosed
	}
	if err := s.ensureProcessLocked(ctx); err != nil {
		s.mu.Unlock()
		return "", err
	}
	proc := s.proc
	s.sideQuestions++ // keeps the idle clock from ending the process
	s.mu.Unlock()
	defer s.sideQuestionEnded(proc)
	request := map[string]any{"subtype": "side_question", "question": question}
	if len(history) > 0 {
		request["history"] = history
	}
	raw, err := proc.requestCancellable(ctx, request)
	if err != nil {
		return "", sideQuestionError(err)
	}
	var reply struct {
		Response string `json:"response"`
		// Synthetic marks a text the CLI wrote because the model did not
		// answer, such as when it tried to call a tool.
		Synthetic bool `json:"synthetic"`
	}
	if err := json.Unmarshal(raw, &reply); err != nil {
		return "", fmt.Errorf("read claude side answer: %w", err)
	}
	if reply.Synthetic || reply.Response == "" {
		return "", fmt.Errorf("%w: %s", ErrNoSideAnswer, reply.Response)
	}
	return reply.Response, nil
}

// sideQuestionEnded starts the idle clock again after the last side question
// of an idle session.
func (s *Session) sideQuestionEnded(proc *process) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.sideQuestions--
	if s.sideQuestions == 0 && s.proc == proc && !s.stopped && !s.translator.Busy() {
		s.startIdleLocked()
	}
}

func sideQuestionError(err error) error {
	if errors.Is(err, errProcessExited) {
		return ErrSideQuestionInterrupted
	}
	var refused *controlError
	if errors.As(err, &refused) {
		switch refused.code {
		case codeUnsupportedRequest:
			return ErrSideQuestionUnsupported
		case codeSideQuestionCancelled:
			return fmt.Errorf("ask claude a side question: %w", context.Canceled)
		}
	}
	return fmt.Errorf("ask claude a side question: %w", err)
}
