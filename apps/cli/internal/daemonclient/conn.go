package daemonclient

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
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

// Dialer opens a persistent connection to the daemon at wsURL.
type Dialer func(ctx context.Context, wsURL string) (Conn, error)

// DialPersistent is the Dialer that opens a real daemon connection.
func DialPersistent(ctx context.Context, wsURL string) (Conn, error) {
	return NewPersistent(ctx, wsURL)
}

// Connect opens a connection to the daemon at wsURL with dial, naming the
// address when it fails.
func Connect(ctx context.Context, dial Dialer, wsURL string) (Conn, error) {
	conn, err := dial(ctx, wsURL)
	if err != nil {
		return nil, fmt.Errorf("connect to daemon at %s: %w", wsURL, err)
	}
	return conn, nil
}
