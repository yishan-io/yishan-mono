package rpc

import (
	"errors"
	"sync"
	"time"

	"github.com/gorilla/websocket"

	relayprotocol "yishan/packages/relay-protocol-go"

	"yishan/apps/cli/internal/terminal"
)

const (
	terminalOutputFlushInterval = 16 * time.Millisecond
	terminalOutputMaxBatchBytes = 32 * 1024
	websocketWriteTimeout       = 5 * time.Second
)

var errConnectionClosed = errors.New("connection is closed")

// Connection is the state of one WebSocket connection: write serialization,
// close hooks, the frontend event stream, and terminal session subscriptions.
// The zero value is usable (no underlying socket) for tests.
type Connection struct {
	conn                            *websocket.Conn
	writeMu                         sync.Mutex
	closeOnce                       sync.Once
	closeHooksMu                    sync.Mutex
	closeHooks                      []func()
	isClosed                        bool
	subsMu                          sync.Mutex
	subscriptions                   map[string]subscriptionHandle
	eventsMu                        sync.Mutex
	eventsCancel                    func()
	lastTerminalInputSessionID      string
	lastTerminalInputSessionIDBytes []byte
}

type subscriptionHandle struct {
	sessionID      string
	subscriptionID uint64
	cancel         func(sessionID string, subscriptionID uint64)
}

// NewConnection wraps a WebSocket connection.
func NewConnection(conn *websocket.Conn) *Connection {
	return &Connection{conn: conn, subscriptions: make(map[string]subscriptionHandle)}
}

// IsOpen reports whether the connection has an underlying WebSocket socket.
func (c *Connection) IsOpen() bool {
	if c == nil {
		return false
	}
	c.writeMu.Lock()
	defer c.writeMu.Unlock()
	return c.conn != nil
}

// TerminalInputSessionID resolves the session id prefix of a binary frame,
// caching the last value to avoid repeated string allocations.
func (c *Connection) TerminalInputSessionID(raw []byte) string {
	if stringBytesEqual(raw, c.lastTerminalInputSessionIDBytes) {
		return c.lastTerminalInputSessionID
	}

	c.lastTerminalInputSessionID = string(raw)
	c.lastTerminalInputSessionIDBytes = append(c.lastTerminalInputSessionIDBytes[:0], raw...)
	return c.lastTerminalInputSessionID
}

// WriteJSON writes a JSON message to the connection with a write deadline.
func (c *Connection) WriteJSON(v any) error {
	return c.write(func() error { return c.conn.WriteJSON(v) })
}

// WriteBinary sends a binary WebSocket frame. Used for terminal I/O fast-path
// to avoid JSON marshal overhead on every PTY output chunk.
func (c *Connection) WriteBinary(data []byte) error {
	return c.write(func() error { return c.conn.WriteMessage(websocket.BinaryMessage, data) })
}

func (c *Connection) write(write func() error) error {
	c.writeMu.Lock()
	if c.conn == nil {
		c.writeMu.Unlock()
		return errConnectionClosed
	}
	err := c.writeWithDeadline(write)
	c.writeMu.Unlock()
	if err != nil {
		c.Close()
	}
	return err
}

func (c *Connection) writeWithDeadline(write func() error) error {
	if err := c.conn.SetWriteDeadline(time.Now().Add(websocketWriteTimeout)); err != nil {
		return err
	}
	defer func() { _ = c.conn.SetWriteDeadline(time.Time{}) }()
	return write()
}

// Notify sends a server-initiated JSON-RPC notification.
func (c *Connection) Notify(method string, params any) error {
	return c.WriteJSON(Notification{JSONRPC: "2.0", Method: method, Params: params})
}

// Close runs close hooks, cancels terminal subscriptions and the event stream,
// then closes the underlying socket. Safe to call multiple times.
func (c *Connection) Close() {
	c.closeOnce.Do(func() {
		conn := c.detachConnection()
		c.runCloseHooks()
		c.cancelSubscriptions()
		c.DetachEventStream()
		if conn != nil {
			_ = conn.Close() // best-effort cleanup; error is irrelevant at this point
		}
	})
}

func (c *Connection) detachConnection() *websocket.Conn {
	c.writeMu.Lock()
	defer c.writeMu.Unlock()
	conn := c.conn
	c.conn = nil
	return conn
}

func (c *Connection) runCloseHooks() {
	c.closeHooksMu.Lock()
	c.isClosed = true
	hooks := c.closeHooks
	c.closeHooks = nil
	c.closeHooksMu.Unlock()
	for _, hook := range hooks {
		hook()
	}
}

func (c *Connection) cancelSubscriptions() {
	c.subsMu.Lock()
	handles := make([]subscriptionHandle, 0, len(c.subscriptions))
	for key, handle := range c.subscriptions {
		delete(c.subscriptions, key)
		handles = append(handles, handle)
	}
	c.subsMu.Unlock()
	for _, handle := range handles {
		handle.cancel(handle.sessionID, handle.subscriptionID)
	}
}

// AddCloseHook registers a callback run when the connection closes.
func (c *Connection) AddCloseHook(hook func()) {
	c.closeHooksMu.Lock()
	isClosed := c.isClosed
	if !isClosed {
		c.closeHooks = append(c.closeHooks, hook)
	}
	c.closeHooksMu.Unlock()
	if isClosed {
		hook()
	}
}

// AttachSubscription streams terminal events for one session to the client as
// binary output frames, replacing any prior subscription for the same session.
func (c *Connection) AttachSubscription(
	sessionID string,
	subscriptionID uint64,
	events <-chan terminal.Event,
	cancel func(sessionID string, subscriptionID uint64),
) {
	handle := subscriptionHandle{sessionID: sessionID, subscriptionID: subscriptionID, cancel: cancel}
	previous, hasPrevious, isAttached := c.registerSubscription(handle)
	if !isAttached {
		cancel(sessionID, subscriptionID)
		return
	}
	if hasPrevious {
		previous.cancel(previous.sessionID, previous.subscriptionID)
	}

	go func() {
		if err := c.streamTerminalEvents(sessionID, events); err != nil {
			c.DetachSubscription(sessionID)
		}
	}()
}

func (c *Connection) registerSubscription(handle subscriptionHandle) (subscriptionHandle, bool, bool) {
	c.closeHooksMu.Lock()
	defer c.closeHooksMu.Unlock()
	if c.isClosed {
		return subscriptionHandle{}, false, false
	}
	c.subsMu.Lock()
	defer c.subsMu.Unlock()
	previous, hasPrevious := c.subscriptions[handle.sessionID]
	c.subscriptions[handle.sessionID] = handle
	return previous, hasPrevious, true
}

// DetachSubscription stops streaming terminal events for a session.
func (c *Connection) DetachSubscription(sessionID string) {
	c.subsMu.Lock()
	handle, ok := c.subscriptions[sessionID]
	if ok {
		delete(c.subscriptions, sessionID)
	}
	c.subsMu.Unlock()

	if ok {
		handle.cancel(handle.sessionID, handle.subscriptionID)
	}
}

func (c *Connection) streamTerminalEvents(sessionID string, events <-chan terminal.Event) error {
	batcher := newTerminalOutputBatcher(sessionID)
	flushTimer := time.NewTimer(terminalOutputFlushInterval)
	if !flushTimer.Stop() {
		select {
		case <-flushTimer.C:
		default:
		}
	}
	defer flushTimer.Stop()

	var flushTimerC <-chan time.Time

	for {
		select {
		case <-flushTimerC:
			flushTimerC = nil
			if err := batcher.flush(c); err != nil {
				return err
			}
		case event, ok := <-events:
			if !ok {
				return batcher.flush(c)
			}
			shouldArmFlush, err := c.handleTerminalEvent(event, batcher)
			if err != nil {
				return err
			}
			if !shouldArmFlush {
				continue
			}
			if flushTimerC != nil {
				continue
			}
			flushTimer.Reset(terminalOutputFlushInterval)
			flushTimerC = flushTimer.C
		}
	}
}

func (c *Connection) handleTerminalEvent(event terminal.Event, batcher *terminalOutputBatcher) (bool, error) {
	switch event.Type {
	case "output":
		if len(event.RawChunk) == 0 {
			return false, nil
		}
		if err := batcher.append(c, event.RawChunk); err != nil {
			return false, err
		}
		return batcher.hasPendingPayload(), nil
	case "exit":
		if err := batcher.flush(c); err != nil {
			return false, err
		}
		return false, c.Notify("terminal.exit", map[string]any{
			"sessionId": event.SessionID,
			"exitCode":  event.ExitCode,
		})
	default:
		return false, nil
	}
}

type terminalOutputBatcher struct {
	sessionID      string
	pendingPayload []byte
}

func newTerminalOutputBatcher(sessionID string) *terminalOutputBatcher {
	return &terminalOutputBatcher{
		sessionID:      sessionID,
		pendingPayload: make([]byte, 0, terminalOutputMaxBatchBytes),
	}
}

func (b *terminalOutputBatcher) append(conn *Connection, chunk []byte) error {
	b.pendingPayload = append(b.pendingPayload, chunk...)
	if len(b.pendingPayload) < terminalOutputMaxBatchBytes {
		return nil
	}
	return b.flush(conn)
}

func (b *terminalOutputBatcher) flush(conn *Connection) error {
	if len(b.pendingPayload) == 0 {
		return nil
	}

	frames := relayprotocol.EncodeBinaryFrame(relayprotocol.BinaryFrameOpcodeOutput, b.sessionID, b.pendingPayload)
	b.pendingPayload = b.pendingPayload[:0]
	return conn.WriteBinary(frames)
}

func (b *terminalOutputBatcher) hasPendingPayload() bool {
	return len(b.pendingPayload) > 0
}

func stringBytesEqual(value []byte, candidate []byte) bool {
	if len(value) != len(candidate) {
		return false
	}
	for index := range value {
		if value[index] != candidate[index] {
			return false
		}
	}
	return true
}
