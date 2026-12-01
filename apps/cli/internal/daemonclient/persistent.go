package daemonclient

import (
	"context"
	"encoding/json"
	"fmt"
	"sync"
	"sync/atomic"
	"time"

	"github.com/gorilla/websocket"
	relayprotocol "yishan/packages/relay-protocol-go"
)

// PersistentClient holds a long-lived WebSocket connection to the daemon and
// multiplexes JSON-RPC calls over it using unique request IDs. Unlike the
// one-shot Client which dials/closes per call, this client keeps the socket
// open and matches responses by ID — matching the pattern used by the
// desktop renderer (DaemonClient.ts).
type PersistentClient struct {
	conn   *websocket.Conn
	connMu sync.Mutex

	nextID atomic.Int64

	pending   map[int64]chan daemonResponse
	pendingMu sync.Mutex

	closed   chan struct{}
	closeErr error
	closeMu  sync.RWMutex

	onNotify   func(method string, params json.RawMessage)
	onNotifyMu sync.RWMutex
}

type daemonResponse struct {
	ID     int64                   `json:"id"`
	Result json.RawMessage         `json:"result,omitempty"`
	Error  *relayprotocol.RPCError `json:"error,omitempty"`
}

const daemonWriteTimeout = 5 * time.Second

// NewPersistent creates a PersistentClient, connects to the daemon, and
// starts the read loop.
func NewPersistent(ctx context.Context, url string) (*PersistentClient, error) {
	conn, _, err := websocket.DefaultDialer.DialContext(ctx, url, nil)
	if err != nil {
		return nil, fmt.Errorf("connect daemon websocket: %w", err)
	}
	c := &PersistentClient{
		conn:    conn,
		pending: make(map[int64]chan daemonResponse),
		closed:  make(chan struct{}),
	}

	go c.readLoop()

	return c, nil
}

// Call sends a JSON-RPC request over the persistent connection and waits for
// the matching response. It returns an *RPCError if the daemon responds with
// a JSON-RPC error.
func (c *PersistentClient) Call(method string, params any, out any) error {
	return c.CallContext(context.Background(), method, params, out)
}

func (c *PersistentClient) CallContext(ctx context.Context, method string, params any, out any) error {
	c.closeMu.RLock()
	select {
	case <-c.closed:
		c.closeMu.RUnlock()
		return c.checkClosed()
	default:
	}
	id := c.nextID.Add(1)
	responseCh := make(chan daemonResponse, 1)

	c.pendingMu.Lock()
	c.pending[id] = responseCh
	c.pendingMu.Unlock()
	c.closeMu.RUnlock()

	defer func() {
		c.pendingMu.Lock()
		delete(c.pending, id)
		c.pendingMu.Unlock()
	}()

	if err := c.writeRequest(id, method, params); err != nil {
		return fmt.Errorf("send daemon RPC request: %w", err)
	}

	var resp daemonResponse
	var ok bool
	select {
	case <-ctx.Done():
		return ctx.Err()
	case resp, ok = <-responseCh:
		if !ok {
			if err := c.checkClosed(); err != nil {
				return err
			}
			return fmt.Errorf("daemon connection closed while waiting for response")
		}
	}

	if resp.Error != nil {
		return &RPCError{Code: resp.Error.Code, Message: resp.Error.Message}
	}

	if out != nil && len(resp.Result) > 0 {
		if err := json.Unmarshal(resp.Result, out); err != nil {
			return fmt.Errorf("decode daemon RPC result: %w", err)
		}
	}

	return nil
}

// SetNotificationHandler registers a callback for JSON-RPC notifications (push
// messages without an id) received from the daemon. The callback is invoked from
// the read loop goroutine and must be non-blocking or quick to return.
func (c *PersistentClient) SetNotificationHandler(handler func(method string, params json.RawMessage)) {
	c.onNotifyMu.Lock()
	c.onNotify = handler
	c.onNotifyMu.Unlock()
}

// Close terminates the WebSocket connection and cancels all pending calls.
// It is safe to call multiple times.
func (c *PersistentClient) Close() error {
	c.closeMu.Lock()
	defer c.closeMu.Unlock()

	select {
	case <-c.closed:
		return c.closeErr
	default:
	}

	c.closeErr = c.conn.Close()
	close(c.closed)

	c.pendingMu.Lock()
	for id, ch := range c.pending {
		close(ch)
		delete(c.pending, id)
	}
	c.pendingMu.Unlock()

	return c.closeErr
}

// ── internal ──────────────────────────────────────────────────────────────────

func (c *PersistentClient) writeRequest(id int64, method string, params any) error {
	c.connMu.Lock()
	defer c.connMu.Unlock()
	if err := c.conn.SetWriteDeadline(time.Now().Add(daemonWriteTimeout)); err != nil {
		return fmt.Errorf("set write deadline: %w", err)
	}
	defer func() { _ = c.conn.SetWriteDeadline(time.Time{}) }()

	idJSON, err := json.Marshal(id)
	if err != nil {
		return fmt.Errorf("encode request id: %w", err)
	}
	var paramsJSON json.RawMessage
	if params != nil {
		paramsJSON, err = json.Marshal(params)
		if err != nil {
			return fmt.Errorf("encode request params: %w", err)
		}
	}
	return c.conn.WriteJSON(relayprotocol.Request{
		JSONRPC: "2.0", ID: idJSON, Method: method, Params: paramsJSON,
	})
}

func (c *PersistentClient) readLoop() {
	defer func() {
		c.Close()
	}()

	for {
		_, payload, err := c.conn.ReadMessage()
		if err != nil {
			return
		}

		c.dispatchResponse(payload)
	}
}

func (c *PersistentClient) dispatchResponse(payload []byte) {
	var msg struct {
		ID     *int64                  `json:"id"`
		Result json.RawMessage         `json:"result"`
		Error  *relayprotocol.RPCError `json:"error"`
		Method string                  `json:"method"`
		Params json.RawMessage         `json:"params"`
	}
	if err := json.Unmarshal(payload, &msg); err != nil {
		return
	}
	if msg.ID == nil {
		c.onNotifyMu.RLock()
		handler := c.onNotify
		c.onNotifyMu.RUnlock()
		if handler != nil {
			handler(msg.Method, msg.Params)
		}
		return
	}
	id := *msg.ID
	c.pendingMu.Lock()
	defer c.pendingMu.Unlock()
	if ch, ok := c.pending[id]; ok {
		select {
		case ch <- daemonResponse{ID: id, Result: msg.Result, Error: msg.Error}:
		default: // Ignore duplicate responses without blocking shutdown.
		}
	}
}

func (c *PersistentClient) checkClosed() error {
	c.closeMu.RLock()
	defer c.closeMu.RUnlock()
	select {
	case <-c.closed:
		if c.closeErr != nil {
			return fmt.Errorf("daemon connection closed: %w", c.closeErr)
		}
		return fmt.Errorf("daemon connection closed")
	default:
		return nil
	}
}
