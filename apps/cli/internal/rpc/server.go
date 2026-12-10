package rpc

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"github.com/gorilla/websocket"
	"github.com/rs/zerolog/log"

	relayprotocol "yishan/packages/relay-protocol-go"
)

const maxInFlightPerConnection = 16

// Handler processes one JSON-RPC method call.
type Handler interface {
	Call(ctx context.Context, connection *Connection, method string, params json.RawMessage) (any, error)
}

// HandlerFunc adapts a plain function to Handler. It exists so tests and
// light-weight harnesses can construct an rpc.Server without implementing
// the Handler interface; production services use typed handlers instead.
type HandlerFunc func(ctx context.Context, connection *Connection, method string, params json.RawMessage) (any, error)

// Call implements Handler.
func (f HandlerFunc) Call(
	ctx context.Context,
	connection *Connection,
	method string,
	params json.RawMessage,
) (any, error) {
	return f(ctx, connection, method, params)
}

// ConnectionHandler is implemented by handlers that want a hook when a
// WebSocket connection is established (e.g. desktop client tracking).
type ConnectionHandler interface {
	OnConnect(connection *Connection, request *http.Request)
}

// BinaryFrameHandler processes binary WebSocket frames (terminal I/O fast-path).
type BinaryFrameHandler interface {
	HandleBinaryFrame(connection *Connection, opcode byte, sessionID string, payload []byte)
}

// Server owns WebSocket connections and JSON-RPC request handling. It does not
// know about workspace, memory, usage, or agent implementations — the Handler
// interface decouples transport from the composed daemon services.
type Server struct {
	// Upgrader upgrades HTTP requests to WebSocket. Empty uses the default
	// (all origins allowed).
	Upgrader websocket.Upgrader
	// Handler dispatches JSON-RPC method calls. Required.
	Handler Handler
	// BinaryFrameHandler processes binary terminal I/O frames. Optional.
	BinaryFrameHandler BinaryFrameHandler
	// MaxInFlightPerConnection bounds concurrent JSON-RPC handlers per
	// connection. Zero uses the default (16).
	MaxInFlightPerConnection int
	// SlowHandlerThreshold is how long a handler may run before the daemon
	// log warns about it. Zero uses the default (5 s).
	SlowHandlerThreshold time.Duration
}

// NewServer creates a server around a handler with the default upgrader.
func NewServer(handler Handler) *Server {
	return &Server{
		Handler: handler,
		Upgrader: websocket.Upgrader{
			CheckOrigin: func(_ *http.Request) bool { return true },
		},
	}
}

// ServeHTTP upgrades the request and runs the JSON-RPC read loop.
func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	conn, err := s.Upgrader.Upgrade(w, r, nil)
	if err != nil {
		log.Error().Err(err).Msg("websocket upgrade failed")
		return
	}
	connection := NewConnection(conn)
	if onConnect, ok := s.Handler.(ConnectionHandler); ok {
		onConnect.OnConnect(connection, r)
	}
	defer connection.Close()
	dispatcher := s.NewDispatcher(connection)
	defer dispatcher.Close()

	for {
		msgType, payload, err := conn.ReadMessage()
		if err != nil {
			if websocket.IsUnexpectedCloseError(
				err,
				websocket.CloseNormalClosure,
				websocket.CloseGoingAway,
				websocket.CloseAbnormalClosure,
			) {
				log.Error().Err(err).Msg("websocket read failed")
			}
			return
		}

		// Binary frames are terminal I/O fast-path — skip JSON-RPC entirely.
		if msgType == websocket.BinaryMessage {
			s.HandleBinaryFrame(connection, payload)
			continue
		}
		dispatcher.Dispatch(payload)
	}
}

// HandleMessage decodes one JSON-RPC request, calls the handler, and builds
// the response. Returns nil for notifications (no id).
func (s *Server) HandleMessage(ctx context.Context, conn *Connection, payload []byte) *relayprotocol.Response {
	var req relayprotocol.Request
	if err := json.Unmarshal(payload, &req); err != nil {
		return &relayprotocol.Response{
			JSONRPC: "2.0",
			Error:   &relayprotocol.RPCError{Code: CodeParseError, Message: "parse error"},
		}
	}

	if req.JSONRPC != "2.0" {
		return &relayprotocol.Response{
			JSONRPC: "2.0",
			ID:      asJSONID(req.ID),
			Error:   &relayprotocol.RPCError{Code: CodeInvalidRequest, Message: "invalid request"},
		}
	}

	finished := s.watchSlowHandler(req.Method, conn.Remote())
	result, err := s.Handler.Call(ctx, conn, req.Method, req.Params)
	finished()
	if err != nil {
		return &relayprotocol.Response{JSONRPC: "2.0", ID: asJSONID(req.ID), Error: MapError(err)}
	}

	if len(req.ID) == 0 {
		return nil
	}

	encoded, err := EncodeResult(result)
	if err != nil {
		log.Error().Err(err).Str("method", req.Method).Msg("rpc result encoding failed")
		return &relayprotocol.Response{
			JSONRPC: "2.0",
			ID:      asJSONID(req.ID),
			Error:   MapError(fmt.Errorf("encode result: %w", err)),
		}
	}
	return &relayprotocol.Response{JSONRPC: "2.0", ID: asJSONID(req.ID), Result: encoded}
}

// HandleBinaryFrame parses a binary WebSocket frame for terminal I/O.
// Frame format: [1 byte opcode] [session ID (null-terminated)] [payload]
func (s *Server) HandleBinaryFrame(conn *Connection, payload []byte) {
	if s.BinaryFrameHandler == nil {
		return
	}

	opcode, sessionID, _, ok := relayprotocol.DecodeBinaryFrame(payload)
	if !ok {
		return
	}
	// Resolve the session id through the connection cache so high-frequency
	// input frames do not reallocate the session id string per frame.
	s.BinaryFrameHandler.HandleBinaryFrame(conn, opcode, conn.TerminalInputSessionID(sessionID), payload)
}
