package relay

import (
	"sync/atomic"

	"github.com/gorilla/websocket"

	"yishan/apps/cli/internal/rpc"
	relayprotocol "yishan/packages/relay-protocol-go"
)

// remoteClient is one client multiplexed over the relay session. It is the
// rpc.Transport of the client's virtual connection: frames go out wrapped in
// envelopes for its client id.
type remoteClient struct {
	id         string
	session    *session
	connection *rpc.Connection
	dispatcher *rpc.Dispatcher
	// gone is set when the relay reports the client disconnected, or the
	// relay connection ended, so Close does not tell the relay again.
	gone atomic.Bool
}

func (r *remoteClient) WriteText(data []byte) error {
	frame, err := relayprotocol.EncodeEnvelope(relayprotocol.Envelope{
		Kind: relayprotocol.KindMsg, ClientID: r.id, Payload: string(data),
	})
	if err != nil {
		return err
	}
	return r.session.write(websocket.TextMessage, frame)
}

func (r *remoteClient) WriteBinary(data []byte) error {
	frame, err := relayprotocol.EncodeClientBinary(r.id, data)
	if err != nil {
		return err
	}
	return r.session.write(websocket.BinaryMessage, frame)
}

// Close forgets the client and, when the daemon closes it, asks the relay to
// disconnect it.
func (r *remoteClient) Close() error {
	r.session.release(r)
	if r.gone.Load() {
		return nil
	}
	frame, err := relayprotocol.EncodeEnvelope(relayprotocol.Envelope{Kind: relayprotocol.KindClose, ClientID: r.id})
	if err != nil {
		return err
	}
	return r.session.write(websocket.TextMessage, frame)
}
