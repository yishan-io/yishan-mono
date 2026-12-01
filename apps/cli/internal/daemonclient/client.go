package daemonclient

import (
	"context"
	"fmt"
)

// Client opens a connection for each RPC call.
type Client struct{ url string }

// RPCError is returned when the daemon responds with a JSON-RPC error.
type RPCError struct {
	Code    int
	Message string
}

func (e *RPCError) Error() string {
	return fmt.Sprintf("daemon RPC error %d: %s", e.Code, e.Message)
}

// New creates a one-shot daemon client.
func New(wsURL string) *Client { return &Client{url: wsURL} }

// Call connects to the daemon and makes one RPC call.
func (c *Client) Call(ctx context.Context, method string, params any, out any) error {
	client, err := NewPersistent(ctx, c.url)
	if err != nil {
		return err
	}
	defer client.Close()
	return client.CallContext(ctx, method, params, out)
}
