package rpc

import (
	"encoding/json"
	"errors"
	"fmt"
	"sync"

	"github.com/gorilla/websocket"

	"yishan/apps/cli/internal/rpc/jsonrpc"
	"yishan/apps/cli/internal/rpc/relay/protocol"
)

var errConnectionClosed = errors.New("connection is closed")

// Transport carries the frames of one connection: a local WebSocket, or a
// client multiplexed over the relay. Connection serializes the calls.
type Transport interface {
	WriteText(data []byte) error
	WriteBinary(data []byte) error
	Close() error
}

// Connection is the state of one client connection: write serialization,
// close hooks, the frontend event stream, and terminal session subscriptions.
// The zero value is usable (no transport) for tests.
type Connection struct {
	transport                       Transport
	remote                          bool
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
	done           chan struct{} // closed when the stream has returned
}

// NewConnection wraps a local WebSocket connection. A nil conn gives a
// connection without a transport (tests).
func NewConnection(conn *websocket.Conn) *Connection {
	connection := &Connection{subscriptions: make(map[string]subscriptionHandle)}
	if conn != nil {
		connection.transport = socketTransport{conn: conn}
	}
	return connection
}

// NewRemoteConnection wraps a client that reaches the daemon through the
// relay. Only methods registered with AllowRemote can be called on it.
func NewRemoteConnection(transport Transport) *Connection {
	return &Connection{transport: transport, remote: true, subscriptions: make(map[string]subscriptionHandle)}
}

// Remote reports whether the client reaches the daemon through the relay.
func (c *Connection) Remote() bool {
	return c != nil && c.remote
}

// IsOpen reports whether the connection still has its transport.
func (c *Connection) IsOpen() bool {
	if c == nil {
		return false
	}
	c.writeMu.Lock()
	defer c.writeMu.Unlock()
	return c.transport != nil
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

// WriteJSON writes one JSON text frame.
func (c *Connection) WriteJSON(v any) error {
	data, err := json.Marshal(v)
	if err != nil {
		return fmt.Errorf("encode message: %w", err)
	}
	return c.write(func(transport Transport) error { return transport.WriteText(data) })
}

// WriteBinary sends a binary frame. Used for terminal I/O fast-path
// to avoid JSON marshal overhead on every PTY output chunk.
func (c *Connection) WriteBinary(data []byte) error {
	return c.write(func(transport Transport) error { return transport.WriteBinary(data) })
}

// write sends one frame and closes the connection when it fails. A frame
// above the relay limit fails alone: the connection stays usable.
func (c *Connection) write(write func(Transport) error) error {
	c.writeMu.Lock()
	if c.transport == nil {
		c.writeMu.Unlock()
		return errConnectionClosed
	}
	err := write(c.transport)
	c.writeMu.Unlock()
	if err != nil && !errors.Is(err, protocol.ErrFrameTooLarge) {
		c.Close()
	}
	return err
}

// Notify sends a server-initiated JSON-RPC notification.
func (c *Connection) Notify(method string, params any) error {
	return c.WriteJSON(jsonrpc.Notification{JSONRPC: "2.0", Method: method, Params: params})
}

// Close runs close hooks, cancels terminal subscriptions and the event stream,
// then closes the transport. Safe to call multiple times.
func (c *Connection) Close() {
	c.closeOnce.Do(func() {
		transport := c.detachTransport()
		c.runCloseHooks()
		c.cancelSubscriptions()
		c.DetachEventStream()
		if transport != nil {
			_ = transport.Close() // best-effort cleanup; error is irrelevant at this point
		}
	})
}

func (c *Connection) detachTransport() Transport {
	c.writeMu.Lock()
	defer c.writeMu.Unlock()
	transport := c.transport
	c.transport = nil
	return transport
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

// AttachSubscription starts a stream and replaces any previous subscription for the same session.
func (c *Connection) AttachSubscription(
	sessionID string,
	subscriptionID uint64,
	stream func() error,
	cancel func(sessionID string, subscriptionID uint64),
) {
	handle := subscriptionHandle{
		sessionID: sessionID, subscriptionID: subscriptionID, cancel: cancel, done: make(chan struct{}),
	}
	previous, hasPrevious, isAttached := c.registerSubscription(handle)
	if !isAttached {
		cancel(sessionID, subscriptionID)
		return
	}
	if hasPrevious {
		previous.cancel(previous.sessionID, previous.subscriptionID)
	}

	go func() {
		err := stream()
		close(handle.done)
		if err != nil {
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

// DetachSubscription stops streaming terminal events for a session and waits until the stream has ended.
func (c *Connection) DetachSubscription(sessionID string) {
	c.subsMu.Lock()
	handle, ok := c.subscriptions[sessionID]
	if ok {
		delete(c.subscriptions, sessionID)
	}
	c.subsMu.Unlock()

	if ok {
		handle.cancel(handle.sessionID, handle.subscriptionID)
		<-handle.done
	}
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
