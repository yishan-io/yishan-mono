package rpc

// JSON-RPC 2.0 reserved error codes plus project-specific server codes. The
// transport owns the wire codes: domain and capability packages return their
// own errors and MapRPCError maps them here.
const (
	CodeParseError     = -32700
	CodeInvalidRequest = -32600
	CodeMethodNotFound = -32601
	CodeInvalidParams  = -32602
	CodeServerError    = -32000

	CodeSessionExists   = -32003
	CodePathRestricted  = -32006
	CodeForbidden       = -32007
	CodeNotFound        = -32004
	CodeSessionInactive = -32005
	CodeToolUnavailable = -32010
)

// Error is a structured RPC error that carries a wire error code. Handlers
// and application-boundary services build it with NewRPCError; MapRPCError
// converts it to the wire RPCError object.
type Error struct {
	Code    int
	Message string
	// Data is the error object's optional data member, such as the reason of
	// an agentSession.* error.
	Data any
}

// Error implements error.
func (e *Error) Error() string { return e.Message }

// NewError builds a structured RPC error for handler and service use.
func NewError(code int, message string) error {
	return &Error{Code: code, Message: message}
}
