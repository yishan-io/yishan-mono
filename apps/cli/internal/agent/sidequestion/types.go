// Package sidequestion keeps the questions a user asks about an agent chat
// without the chat learning about them, and serves the sideQuestion.* RPCs.
// It knows no agent: a chat answers through the Chats port.
package sidequestion

import (
	"errors"

	"yishan/apps/cli/internal/apperror"
)

// The sideQuestion.* methods. A chat whose agent cannot answer side questions
// lists MethodAsk among its snapshot's unsupported calls.
const (
	MethodList   = "sideQuestion.list"
	MethodAsk    = "sideQuestion.ask"
	MethodRetry  = "sideQuestion.retry"
	MethodCancel = "sideQuestion.cancel"
	MethodDelete = "sideQuestion.delete"
)

var (
	// ErrNotFound reports an unknown side question.
	ErrNotFound = apperror.NewSentinel(apperror.NotFound, "side question not found")
	// ErrUnsupported reports an agent, or a version of it, that cannot answer.
	ErrUnsupported = errors.New("this agent does not support side questions")
	// ErrInterrupted reports a chat that ended before it answered.
	ErrInterrupted = errors.New("the chat ended before it answered")
)

// State is where one question stands.
type State string

const (
	StateRunning   State = "running"
	StateDone      State = "done"
	StateFailed    State = "failed"
	StateCancelled State = "cancelled"
)

// Failure is why a question failed, for clients to word.
type Failure string

const (
	// FailureUnsupported: the agent's version cannot answer side questions.
	FailureUnsupported Failure = "unsupported"
	// FailureInterrupted: the chat or the daemon stopped first.
	FailureInterrupted Failure = "interrupted"
	// FailureError: ErrorMessage says why.
	FailureError Failure = "error"
)

// Quote is the text a side question is about: a part of the chat, or lines
// of a diff when File is set.
type Quote struct {
	Text string `json:"text"`
	// MessageID is the message the text was selected in.
	MessageID string `json:"messageId,omitempty"`
	// File names the lines of a diff the text holds.
	File *QuoteFile `json:"file,omitempty"`
}

// Side is the version of a file that a diff's line numbers count in.
type Side string

const (
	// SideOld counts in the file before the change: removed lines.
	SideOld Side = "old"
	// SideNew counts in the file after the change: added and kept lines.
	SideNew Side = "new"
)

// QuoteFile is where the quoted lines of a diff are: a path relative to the
// workspace, and the first and last line, counted from 1 on Side.
type QuoteFile struct {
	Path      string `json:"path"`
	Side      Side   `json:"side"`
	StartLine int    `json:"startLine"`
	EndLine   int    `json:"endLine"`
}

// Exchange is one question and its answer.
type Exchange struct {
	ID string `json:"id"`
	// Question is empty when the user asked to explain the quote.
	Question string `json:"question"`
	// Answer is the text so far while the question runs, if the agent tells it.
	Answer       string  `json:"answer"`
	State        State   `json:"state"`
	Failure      Failure `json:"failure,omitempty"`
	ErrorMessage string  `json:"errorMessage,omitempty"`
	// AskedAt and FinishedAt are Unix milliseconds; FinishedAt is 0 while running.
	AskedAt    int64 `json:"askedAt"`
	FinishedAt int64 `json:"finishedAt"`
}

// Item is one side question with its follow-ups, oldest first.
type Item struct {
	ID        string     `json:"id"`
	SessionID string     `json:"sessionId"`
	Quote     *Quote     `json:"quote,omitempty"`
	Exchanges []Exchange `json:"exchanges"`
	CreatedAt int64      `json:"createdAt"`
}

// ListParams names the chat.
type ListParams struct {
	SessionID string `json:"sessionId"`
}

// ListResult holds a chat's side questions, newest first.
type ListResult struct {
	SideQuestions []Item `json:"sideQuestions"`
}

// AskParams ask a new side question, or a follow-up when SideQuestionID is
// set. A new one may have a quote without a question: explain the quote.
type AskParams struct {
	SessionID      string `json:"sessionId"`
	SideQuestionID string `json:"sideQuestionId,omitempty"`
	Question       string `json:"question"`
	Quote          *Quote `json:"quote,omitempty"`
}

// RefParams name one side question.
type RefParams struct {
	SideQuestionID string `json:"sideQuestionId"`
}

// ActionResult acknowledges a cancel or delete.
type ActionResult struct{}

// Changed is the sideQuestion.changed event: a side question was asked,
// answered, failed or deleted.
type Changed struct {
	SessionID      string `json:"sessionId"`
	SideQuestionID string `json:"sideQuestionId"`
}

// Progress is the sideQuestion.progress event: the text so far of a running
// question's answer. Each event replaces the one before it.
type Progress struct {
	SessionID      string `json:"sessionId"`
	SideQuestionID string `json:"sideQuestionId"`
	ExchangeID     string `json:"exchangeId"`
	Text           string `json:"text"`
}
