package relay

import (
	"context"
	"testing"
	"time"

	"github.com/gorilla/websocket"

	relayprotocol "yishan/packages/relay-protocol-go"
)

func TestClient_Run_NotifiesOnEachSuccessfulConnection(t *testing.T) {
	relay := newFakeRelay(t)
	connected := make(chan context.Context, 2)
	client := NewClient(ClientConfig{
		Enabled: true, URL: relay.url, StaticToken: "test-token", Server: noopServer(),
		OnConnected: func(ctx context.Context) { connected <- ctx },
	})
	runClient(t, client)

	for range 2 {
		peer := relay.accept(t)
		select {
		case <-connected:
		case <-time.After(testTimeout):
			t.Fatal("OnConnected was not called for a successful relay connection")
		}
		_ = peer.conn.Close() // force the client to reconnect
	}
}

func TestClient_Run_SendsPingFrames(t *testing.T) {
	relay := newFakeRelay(t)
	client := NewClient(ClientConfig{Enabled: true, URL: relay.url, StaticToken: "test-token", Server: noopServer()})
	client.pingEvery = 10 * time.Millisecond
	runClient(t, client)
	peer := relay.accept(t)

	_ = peer.conn.SetReadDeadline(time.Now().Add(testTimeout))
	messageType, data, err := peer.conn.ReadMessage()
	if err != nil {
		t.Fatalf("read ping: %v", err)
	}
	if messageType != websocket.TextMessage || string(data) != relayprotocol.PingFrame {
		t.Fatalf("frame = %q, want %q", data, relayprotocol.PingFrame)
	}
}

func TestClient_Run_CancellationClosesIdlePeer(t *testing.T) {
	relay := newFakeRelay(t)
	client := NewClient(ClientConfig{Enabled: true, URL: relay.url, StaticToken: "test-token", Server: noopServer()})
	ctx, cancel := context.WithCancel(context.Background())
	runDone := make(chan struct{})
	go func() {
		client.Run(ctx)
		close(runDone)
	}()
	peer := relay.accept(t)
	cancel()

	expectSignal(t, runDone, "client Run did not return after cancellation")
	_ = peer.conn.SetReadDeadline(time.Now().Add(testTimeout))
	for {
		if _, _, err := peer.conn.ReadMessage(); err != nil {
			if isTimeout(err) {
				t.Fatalf("idle relay peer was not closed after cancellation: %v", err)
			}
			return
		}
	}
}

func TestClient_Run_DialsWithNodeIDProtocolAndBearerToken(t *testing.T) {
	relay := newFakeRelay(t)
	client := NewClient(ClientConfig{
		NodeID: "node-42", Enabled: true, URL: relay.url, StaticToken: "test-token", Server: noopServer(),
	})
	runClient(t, client)

	select {
	case request := <-relay.dials:
		query := request.URL.Query()
		if query.Get("nodeId") != "node-42" || query.Get("protocol") != "2" ||
			request.Header.Get("Authorization") != "Bearer test-token" {
			t.Fatalf("dial = %s, auth %q", request.URL, request.Header.Get("Authorization"))
		}
	case <-time.After(testTimeout):
		t.Fatal("relay was not dialed")
	}
}

func isTimeout(err error) bool {
	type timeout interface{ Timeout() bool }
	t, ok := err.(timeout)
	return ok && t.Timeout()
}
