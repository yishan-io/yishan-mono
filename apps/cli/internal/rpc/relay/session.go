package relay

import (
	"context"
	"encoding/json"
	"errors"
	"sync"
	"time"

	"github.com/gorilla/websocket"
	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/rpc/jsonrpc"
	"yishan/apps/cli/internal/rpc/relay/protocol"
)

const (
	// pingInterval is how often the daemon sends protocol.PingFrame.
	pingInterval = 30 * time.Second
	// readTimeout ends a session that has received nothing, not even a pong,
	// for this long.
	readTimeout       = 2*pingInterval + 15*time.Second
	relayWriteTimeout = 10 * time.Second
	// maxClients bounds the clients of one relay session; each has its own
	// dispatcher with up to rpc.Server.MaxInFlightPerConnection handlers.
	maxClients = 32
)

var errSessionClosed = errors.New("relay session is closed")

// session is one relay connection (protocol v2). Every client of the relay
// is a virtual connection: its own rpc.Connection and dispatcher, so clients
// never see each other's replies or events, and a slow request of one client
// never blocks another.
type session struct {
	server *rpc.Server
	conn   *websocket.Conn

	writeMu sync.Mutex
	closed  bool

	mu      sync.Mutex
	clients map[string]*remoteClient

	onEvent EventHandler
	// eventSlots holds one token per webhook event being handled; events
	// counts their goroutines.
	eventSlots chan struct{}
	events     sync.WaitGroup
}

// runSession runs one relay connection until it fails or ctx ends. It
// cancels the webhook events still being handled and waits for them.
func (c *Client) runSession(ctx context.Context, conn *websocket.Conn) {
	s := &session{
		server: c.server, conn: conn, clients: make(map[string]*remoteClient),
		onEvent: c.onEvent, eventSlots: make(chan struct{}, maxEventsInFlight),
	}
	defer s.events.Wait()
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	defer func() { _ = conn.Close() }() // ends the session; the error does not matter
	defer s.closeAll()
	readDone := make(chan struct{})
	defer close(readDone)
	go s.keepAlive(ctx, c.pingEvery, readDone)
	s.readLoop(ctx)
}

// keepAlive sends heartbeats until the read loop ends, and closes the socket
// when ctx ends so the read loop returns.
func (s *session) keepAlive(ctx context.Context, every time.Duration, readDone <-chan struct{}) {
	ticker := time.NewTicker(every)
	defer ticker.Stop()
	for {
		select {
		case <-readDone:
			return
		case <-ctx.Done():
			_ = s.conn.Close() // unblocks the read loop; the error does not matter
			return
		case <-ticker.C:
			if err := s.write(websocket.TextMessage, []byte(protocol.PingFrame)); err != nil {
				return
			}
		}
	}
}

func (s *session) readLoop(ctx context.Context) {
	for {
		_ = s.conn.SetReadDeadline(time.Now().Add(readTimeout)) // a failure shows up in ReadMessage
		messageType, payload, err := s.conn.ReadMessage()
		if err != nil {
			logReadError(err)
			return
		}
		switch messageType {
		case websocket.TextMessage:
			s.handleText(ctx, payload)
		case websocket.BinaryMessage:
			s.handleBinary(payload)
		}
	}
}

func logReadError(err error) {
	if websocket.IsUnexpectedCloseError(
		err,
		websocket.CloseGoingAway,
		websocket.CloseAbnormalClosure,
		websocket.CloseNormalClosure,
	) {
		log.Warn().Err(err).Msg("relay websocket read failed")
		return
	}
	log.Info().Err(err).Msg("relay websocket disconnected")
}

func (s *session) handleText(ctx context.Context, payload []byte) {
	if string(payload) == protocol.PongFrame {
		return
	}
	// An unreadable frame fails in DecodeEnvelope below, which logs it.
	if kind, err := protocol.FrameKind(payload); err == nil && kind == protocol.KindEvent {
		s.handleEvent(ctx, payload)
		return
	}
	envelope, err := protocol.DecodeEnvelope(payload)
	if err != nil {
		log.Warn().Err(err).Msg("relay: dropped invalid frame")
		return
	}
	switch envelope.Kind {
	case protocol.KindOpen:
		s.open(envelope.ClientID)
	case protocol.KindClose:
		s.clientGone(envelope.ClientID)
	case protocol.KindMsg:
		s.deliver(envelope.ClientID, []byte(envelope.Payload))
	}
}

// handleBinary passes a client's terminal frame (keyboard input) to the
// daemon's binary handler on that client's virtual connection.
func (s *session) handleBinary(payload []byte) {
	clientID, frame, err := protocol.DecodeClientBinary(payload)
	if err != nil {
		log.Warn().Err(err).Msg("relay: dropped invalid binary frame")
		return
	}
	s.mu.Lock()
	client := s.clients[clientID]
	s.mu.Unlock()
	if client == nil {
		log.Debug().Str("clientId", clientID).Msg("relay: dropped binary frame for an unknown client")
		return
	}
	s.server.HandleBinaryFrame(client.connection, frame)
}

// open starts a virtual connection. An open for a known client replaces it.
func (s *session) open(clientID string) {
	s.clientGone(clientID)
	client := &remoteClient{id: clientID, session: s}
	client.connection = rpc.NewRemoteConnection(client)
	client.dispatcher = s.server.NewDispatcher(client.connection)

	s.mu.Lock()
	full := len(s.clients) >= maxClients
	if !full {
		s.clients[clientID] = client
	}
	s.mu.Unlock()
	if full {
		log.Warn().Str("clientId", clientID).Msg("relay: too many clients; closing the new one")
		client.connection.Close()
	}
}

// clientGone closes the virtual connection of a client the relay reports
// disconnected. Its close hooks cancel event streams and subscriptions.
func (s *session) clientGone(clientID string) {
	s.mu.Lock()
	client := s.clients[clientID]
	s.mu.Unlock()
	if client != nil {
		client.gone.Store(true)
		client.connection.Close()
	}
}

func (s *session) deliver(clientID string, payload []byte) {
	s.mu.Lock()
	client := s.clients[clientID]
	s.mu.Unlock()
	if client == nil {
		log.Debug().Str("clientId", clientID).Msg("relay: dropped frame for an unknown client")
		return
	}
	if client.dispatcher.TryDispatch(payload) {
		return
	}
	if reply := busyReply(payload); reply != nil {
		if err := client.connection.WriteJSON(reply); err != nil {
			log.Warn().Err(err).Msg("relay: busy reply write failed")
		}
	}
}

// busyReply answers a request that found every handler slot of its client
// taken. Notifications (no id) get no answer.
func busyReply(payload []byte) *jsonrpc.Response {
	var request struct {
		ID json.RawMessage `json:"id"`
	}
	if json.Unmarshal(payload, &request) != nil || len(request.ID) == 0 {
		return nil
	}
	return &jsonrpc.Response{
		JSONRPC: "2.0",
		ID:      request.ID,
		Error:   &jsonrpc.Error{Code: rpc.CodeServerError, Message: "too many requests in flight"},
	}
}

// release forgets a closed client and lets its running handlers finish.
func (s *session) release(client *remoteClient) {
	s.mu.Lock()
	if s.clients[client.id] == client {
		delete(s.clients, client.id)
	}
	s.mu.Unlock()
	go client.dispatcher.Close()
}

// closeAll closes every virtual connection when the relay connection ends.
func (s *session) closeAll() {
	s.writeMu.Lock()
	s.closed = true
	s.writeMu.Unlock()

	s.mu.Lock()
	clients := make([]*remoteClient, 0, len(s.clients))
	for _, client := range s.clients {
		clients = append(clients, client)
	}
	s.mu.Unlock()
	for _, client := range clients {
		client.gone.Store(true)
		client.connection.Close()
	}
}

// write sends one frame on the relay socket. Writes of all clients share the
// socket, so they are serialized here. A failed write closes the socket,
// which ends the session.
func (s *session) write(messageType int, data []byte) error {
	s.writeMu.Lock()
	defer s.writeMu.Unlock()
	if s.closed {
		return errSessionClosed
	}
	_ = s.conn.SetWriteDeadline(time.Now().Add(relayWriteTimeout)) // a failure shows up in WriteMessage
	err := s.conn.WriteMessage(messageType, data)
	if err != nil {
		_ = s.conn.Close() // ends the read loop; the error does not matter
	}
	return err
}
