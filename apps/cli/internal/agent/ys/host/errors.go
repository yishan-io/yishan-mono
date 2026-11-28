package host

import (
	"errors"
	"fmt"
)

var (
	// ErrHostClosed is returned by Open after Close.
	ErrHostClosed = errors.New("ys host: closed")
	// ErrSessionClosed is returned by any session operation after Stop or Close.
	ErrSessionClosed = errors.New("ys session: closed")
	// ErrSessionExists is returned by Open when the session id is already open.
	ErrSessionExists = errors.New("ys session: already open")
	// ErrAbortTimeout is returned by Abort when the run did not settle before the
	// caller's deadline; the caller can fall back to Stop.
	ErrAbortTimeout = errors.New("ys session: abort did not settle in time")
	// ErrNothingToCompact is returned by Compact when the session is too short
	// to compact or was just compacted.
	ErrNothingToCompact = errors.New("ys session: nothing to compact")
)

// InvalidOptionsError reports a missing or malformed open option.
type InvalidOptionsError struct {
	Field  string
	Reason string
}

func (e *InvalidOptionsError) Error() string {
	return fmt.Sprintf("ys session: invalid %s: %s", e.Field, e.Reason)
}

// PanicError is a panic raised inside the SDK and recovered at the host
// boundary. The session that raised it no longer accepts operations.
type PanicError struct {
	Op    string
	Value any
}

func (e *PanicError) Error() string {
	return fmt.Sprintf("ys session: panic during %s: %v", e.Op, e.Value)
}
