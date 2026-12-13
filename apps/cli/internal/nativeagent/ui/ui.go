// Package ui is the Yishan agent's user-interaction port: how a session asks
// the person at the desktop a question and shows them notices. Questions are
// structured (options with descriptions, multi-select, free-form answers), so
// the desktop renders them directly instead of parsing a formatted title.
package ui

import (
	"context"
	"fmt"
	"time"
)

// Kind is the kind of answer a question expects.
type Kind string

const (
	// KindChoice picks one option, several with AllowMultiple, or a free-form
	// answer with AllowFreeform.
	KindChoice Kind = "choice"
	// KindText asks for free text.
	KindText Kind = "text"
	// KindConfirm asks yes or no.
	KindConfirm Kind = "confirm"
)

// Option is one selectable answer.
type Option struct {
	Title       string
	Description string
}

// Question is one request for user input.
type Question struct {
	Kind          Kind
	Text          string
	Context       string // shown before the question; optional
	Options       []Option
	AllowMultiple bool
	AllowFreeform bool
	Placeholder   string
	// Timeout dismisses a question asked alone after this long; zero waits
	// until the context ends. A set of several questions has no timeout.
	Timeout time.Duration
}

// Answer is the user's reply. A dismissed question has Cancelled set and no
// other fields.
type Answer struct {
	Selections []string // option titles, for KindChoice
	Text       string   // free-form text, for KindText or a free-form choice
	Confirmed  bool     // for KindConfirm
	Cancelled  bool
}

// Level is a notice's severity.
type Level string

const (
	LevelInfo    Level = "info"
	LevelWarning Level = "warning"
	LevelError   Level = "error"
)

// Port delivers questions and notices for one session. Ask shows its
// questions together and blocks until the user submits an answer to each or
// ctx ends; it must return when ctx ends, since that is how an aborted turn
// releases a pending request. It returns one answer per question, in order.
// The user dismisses the questions as a whole: then every answer is Cancelled.
type Port interface {
	Ask(ctx context.Context, questions ...Question) ([]Answer, error)
	Notify(message string, level Level)
}

// AskOne asks a single question.
func AskOne(ctx context.Context, port Port, question Question) (Answer, error) {
	answers, err := port.Ask(ctx, question)
	if err != nil {
		return Answer{}, err
	}
	if len(answers) != 1 {
		return Answer{}, fmt.Errorf("asked one question, got %d answers", len(answers))
	}
	return answers[0], nil
}
