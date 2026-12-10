package daemonclient

import (
	"context"
	"encoding/json"
	"errors"
)

// Conn is a long-lived daemon connection; *PersistentClient is one. Callers
// depend on it so tests can fake the daemon.
type Conn interface {
	Call(method string, params any, out any) error
	CallContext(ctx context.Context, method string, params any, out any) error
	SetNotificationHandler(handler func(method string, params json.RawMessage))
	Close() error
}

var _ Conn = (*PersistentClient)(nil)

// IsRPCCode reports whether err carries the given daemon JSON-RPC code.
func IsRPCCode(err error, code int) bool {
	var rpcErr *RPCError
	return errors.As(err, &rpcErr) && rpcErr.Code == code
}
