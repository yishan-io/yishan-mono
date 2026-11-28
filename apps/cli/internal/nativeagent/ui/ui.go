// Package ui is the Yishan agent's user-interaction port: how a session asks
// the person at the desktop a question and shows them notices. Questions are
// structured (options with descriptions, multi-select, free-form answers), so
// the desktop renders them directly instead of parsing a formatted title.
package ui

import (
	"context"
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
	// Timeout dismisses the question after this long; zero waits until the
	// context ends.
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

// Port delivers questions and notices for one session. Ask blocks until the
// user answers or ctx ends; it must return when ctx ends, since that is how an
// aborted turn releases a pending question.
type Port interface {
	Ask(ctx context.Context, question Question) (Answer, error)
	Notify(message string, level Level)
}
