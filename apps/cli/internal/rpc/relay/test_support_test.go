package relay

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"

	"yishan/apps/cli/internal/rpc"
	relayprotocol "yishan/packages/relay-protocol-go"
)

const testTimeout = 2 * time.Second

// fakeRelay accepts daemon connections and hands each to the test.
type fakeRelay struct {
	url   string
	conns chan *websocket.Conn
	dials chan *http.Request
}

func newFakeRelay(t *testing.T) *fakeRelay {
	t.Helper()
	relay := &fakeRelay{conns: make(chan *websocket.Conn, 4), dials: make(chan *http.Request, 4)}
	upgrader := websocket.Upgrader{CheckOrigin: func(*http.Request) bool { return true }}
	server := httptest.NewServer(http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		select {
		case relay.dials <- request:
		default:
		}
		conn, err := upgrader.Upgrade(writer, request, nil)
		if err != nil {
			return
		}
		relay.conns <- conn
	}))
	t.Cleanup(server.Close)
	relay.url = "ws" + strings.TrimPrefix(server.URL, "http")
	return relay
}

// accept waits for the daemon to connect.
func (f *fakeRelay) accept(t *testing.T) *relayPeer {
	t.Helper()
	select {
	case conn := <-f.conns:
		t.Cleanup(func() { _ = conn.Close() })
		return &relayPeer{t: t, conn: conn}
	case <-time.After(testTimeout):
		t.Fatal("the daemon did not connect to the relay")
		return nil
	}
}

// relayPeer is the relay side of one daemon connection.
type relayPeer struct {
	t    *testing.T
	conn *websocket.Conn
}

func (p *relayPeer) send(kind relayprotocol.EnvelopeKind, clientID string, payload string) {
	p.t.Helper()
	frame, err := relayprotocol.EncodeEnvelope(relayprotocol.Envelope{Kind: kind, ClientID: clientID, Payload: payload})
	if err != nil {
		p.t.Fatal(err)
	}
	if err := p.conn.WriteMessage(websocket.TextMessage, frame); err != nil {
		p.t.Fatal(err)
	}
}

// next returns the next envelope from the daemon, skipping heartbeats.
func (p *relayPeer) next() relayprotocol.Envelope {
	p.t.Helper()
	for {
		_ = p.conn.SetReadDeadline(time.Now().Add(testTimeout))
		messageType, data, err := p.conn.ReadMessage()
		if err != nil {
			p.t.Fatalf("read from daemon: %v", err)
		}
		if messageType != websocket.TextMessage || string(data) == relayprotocol.PingFrame {
			continue
		}
		envelope, err := relayprotocol.DecodeEnvelope(data)
		if err != nil {
			p.t.Fatalf("decode %s: %v", data, err)
		}
		return envelope
	}
}

// reply is the part of a JSON-RPC response or notification the tests check.
type reply struct {
	ID     json.RawMessage `json:"id"`
	Method string          `json:"method"`
	Result json.RawMessage `json:"result"`
	Error  *struct {
		Code int `json:"code"`
	} `json:"error"`
}

func decodeReply(t *testing.T, envelope relayprotocol.Envelope) reply {
	t.Helper()
	var decoded reply
	if err := json.Unmarshal([]byte(envelope.Payload), &decoded); err != nil {
		t.Fatalf("decode payload %q: %v", envelope.Payload, err)
	}
	return decoded
}

// startClient runs a relay client with a static token against relay.
func startClient(t *testing.T, relay *fakeRelay, server *rpc.Server) *Client {
	t.Helper()
	client := NewClient(ClientConfig{Enabled: true, URL: relay.url, StaticToken: "test-token", Server: server})
	runClient(t, client)
	return client
}

func runClient(t *testing.T, client *Client) {
	t.Helper()
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() {
		defer close(done)
		client.Run(ctx)
	}()
	t.Cleanup(func() {
		cancel()
		<-done
	})
}

func expectSignal(t *testing.T, signal <-chan struct{}, failure string) {
	t.Helper()
	select {
	case <-signal:
	case <-time.After(testTimeout):
		t.Fatal(failure)
	}
}

func noopServer() *rpc.Server {
	return rpc.NewServer(rpc.HandlerFunc(
		func(context.Context, *rpc.Connection, string, json.RawMessage) (any, error) { return nil, nil },
	))
}
