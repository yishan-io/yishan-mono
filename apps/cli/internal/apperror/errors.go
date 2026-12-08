// Package apperror defines application errors without transport codes.
package apperror

// Code identifies an application error category.
type Code string

const (
	InvalidParams  Code = "invalid_params"
	NotFound       Code = "not_found"
	PathRestricted Code = "path_restricted"
	// Forbidden refuses a call the caller may not make, such as a local-only
	// method called through the relay.
	Forbidden       Code = "forbidden"
	ToolUnavailable Code = "tool_unavailable"
	SessionInactive Code = "session_inactive"
	Internal        Code = "internal"
)

// Error carries an application error category and message.
type Error struct {
	Code    Code
	Message string

	keepContext bool
}

func (e *Error) Error() string { return e.Message }

func New(code Code, message string) *Error {
	return &Error{Code: code, Message: message}
}

// NewSentinel creates an identity error whose wrappers provide message context.
// Keep one instance and match it with errors.Is.
func NewSentinel(code Code, message string) *Error {
	return &Error{Code: code, Message: message, keepContext: true}
}

// DisplayMessage returns the message for the original error chain.
func (e *Error) DisplayMessage(err error) string {
	if e.keepContext {
		return err.Error()
	}
	return e.Message
}
