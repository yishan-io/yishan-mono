package rpc

import (
	"context"
	"errors"
	"sync"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/rpc/jsonrpc"
	"yishan/apps/cli/internal/rpc/relay/protocol"
)

// Dispatcher runs the JSON-RPC requests of one connection concurrently, at
// most Server.MaxInFlightPerConnection at a time, so a slow handler never
// blocks the read loop (and therefore never starves terminal input).
//
// Handlers get a connection-lifetime context rather than the HTTP request
// context: after the WebSocket upgrade the request context is tied to the
// upgrade, not to the connection. Each handler manages its own timeout.
type Dispatcher struct {
	server     *Server
	connection *Connection
	ctx        context.Context
	cancel     context.CancelFunc
	slots      chan struct{}
	inFlight   sync.WaitGroup
}

// NewDispatcher creates the dispatcher of one connection. Close it when the
// connection's read loop ends.
func (s *Server) NewDispatcher(connection *Connection) *Dispatcher {
	maxInFlight := s.MaxInFlightPerConnection
	if maxInFlight <= 0 {
		maxInFlight = maxInFlightPerConnection
	}
	ctx, cancel := context.WithCancel(context.Background())
	return &Dispatcher{
		server: s, connection: connection, ctx: ctx, cancel: cancel, slots: make(chan struct{}, maxInFlight),
	}
}

// Dispatch handles one text frame, waiting for a free slot first.
func (d *Dispatcher) Dispatch(payload []byte) {
	d.slots <- struct{}{}
	d.start(payload)
}

// TryDispatch handles one text frame like Dispatch, but returns false at once
// when every slot is taken. A reader shared by several connections uses it.
func (d *Dispatcher) TryDispatch(payload []byte) bool {
	select {
	case d.slots <- struct{}{}:
		d.start(payload)
		return true
	default:
		return false
	}
}

func (d *Dispatcher) start(payload []byte) {
	d.inFlight.Add(1)
	go func() {
		defer func() {
			<-d.slots
			d.inFlight.Done()
		}()
		d.reply(d.server.HandleMessage(d.ctx, d.connection, payload))
	}()
}

// reply writes the response. A reply too large for the relay is answered
// with CodeFrameTooLarge instead, so the caller is not left waiting.
func (d *Dispatcher) reply(response *jsonrpc.Response) {
	if response == nil {
		return
	}
	err := d.connection.WriteJSON(response)
	if errors.Is(err, protocol.ErrFrameTooLarge) && response.ID != nil {
		err = d.connection.WriteJSON(&jsonrpc.Response{
			JSONRPC: "2.0",
			ID:      response.ID,
			Error:   &jsonrpc.Error{Code: protocol.CodeFrameTooLarge, Message: "reply too large"},
		})
	}
	if err != nil {
		log.Warn().Err(err).Bool("remote", d.connection.Remote()).Msg("rpc reply write failed")
	}
}

// Close waits for the running handlers to return, then cancels the
// connection context.
func (d *Dispatcher) Close() {
	d.inFlight.Wait()
	d.cancel()
}
