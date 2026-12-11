package relay

import (
	"context"
	"encoding/base64"
	"errors"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gorilla/websocket"

	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/rpc/relay/protocol"
)

// startEventClient runs a relay client whose webhook events go to handler.
func startEventClient(t *testing.T, server *rpc.Server, handler EventHandler) (*relayPeer, *fakeRelay) {
	t.Helper()
	relay := newFakeRelay(t)
	client := NewClient(ClientConfig{
		Enabled: true, URL: relay.url, StaticToken: "test-token", Server: server, OnEvent: handler,
	})
	runClient(t, client)
	return relay.accept(t), relay
}

func (p *relayPeer) sendEvent(id, body string) {
	p.t.Helper()
	frame, err := protocol.EncodeEventFrame(protocol.EventFrame{ID: id, Event: protocol.HookEvent{
		HookID: "hook-1", Source: protocol.HookSourceWebhook, ReceivedAt: "2026-12-12T09:00:00.000Z",
		Headers: map[string]string{"content-type": "text/plain"}, Body: body,
	}})
	if err != nil {
		p.t.Fatal(err)
	}
	if err := p.conn.WriteMessage(websocket.TextMessage, frame); err != nil {
		p.t.Fatal(err)
	}
}

func (p *relayPeer) nextAck() protocol.EventAck {
	p.t.Helper()
	_ = p.conn.SetReadDeadline(time.Now().Add(testTimeout))
	_, data, err := p.conn.ReadMessage()
	if err != nil {
		p.t.Fatalf("read ack: %v", err)
	}
	ack, err := protocol.DecodeEventAck(data)
	if err != nil {
		p.t.Fatalf("decode %s: %v", data, err)
	}
	return ack
}

func encoded(body string) string { return base64.StdEncoding.EncodeToString([]byte(body)) }

func TestEvents_AckEachStatusButNotAFailure(t *testing.T) {
	peer, _ := startEventClient(t, noopServer(), func(_ context.Context, event HookEvent) (
		protocol.EventAckStatus, string, error,
	) {
		if event.HookID != "hook-1" || event.Headers["content-type"] != "text/plain" {
			return protocol.EventRejected, "unexpected event", nil
		}
		if string(event.Body) == "fail" {
			return "", "", errors.New("disk full")
		}
		return protocol.EventAckStatus(event.Body), "", nil
	})
	peer.sendEvent("e-fail", encoded("fail"))
	for _, want := range []protocol.EventAckStatus{
		protocol.EventAccepted, protocol.EventDuplicate, protocol.EventRejected,
	} {
		peer.sendEvent("e-"+string(want), encoded(string(want)))
		if ack := peer.nextAck(); ack.ID != "e-"+string(want) || ack.Status != want {
			t.Fatalf("ack = %+v, want %s", ack, want)
		}
	}
	peer.sendEvent("e-bad", "not base64!")
	if ack := peer.nextAck(); ack.ID != "e-bad" || ack.Status != protocol.EventRejected {
		t.Fatalf("ack = %+v, want the unreadable body rejected", ack)
	}
}

func TestEvents_ASlowEventDoesNotHoldUpClients(t *testing.T) {
	router := rpc.NewRouter()
	rpc.Register(router, "test.echo", func(_ context.Context, p nameParams) (string, error) {
		return p.Name, nil
	}, rpc.AllowRemote)
	started, release := make(chan struct{}), make(chan struct{})
	peer, _ := startEventClient(t, rpc.NewServer(router), func(ctx context.Context, _ HookEvent) (
		protocol.EventAckStatus, string, error,
	) {
		close(started)
		<-release
		return protocol.EventAccepted, "", ctx.Err()
	})
	peer.sendEvent("e1", encoded("x"))
	expectSignal(t, started, "the event was not handled")
	peer.send(protocol.KindOpen, "c_a", "")
	peer.send(protocol.KindMsg, "c_a", `{"jsonrpc":"2.0","id":"1","method":"test.echo","params":{"name":"hi"}}`)
	if answer := decodeReply(t, peer.next()); string(answer.Result) != `"hi"` {
		t.Fatalf("reply = %+v, want hi while the event is handled", answer)
	}
	close(release)
	if ack := peer.nextAck(); ack.ID != "e1" || ack.Status != protocol.EventAccepted {
		t.Fatalf("ack = %+v", ack)
	}
}

func TestEvents_AreBoundedAndStopWithTheSession(t *testing.T) {
	var running, stopped atomic.Int32
	full := make(chan struct{})
	peer, relay := startEventClient(t, noopServer(), func(ctx context.Context, _ HookEvent) (
		protocol.EventAckStatus, string, error,
	) {
		if running.Add(1) == maxEventsInFlight {
			close(full)
		}
		<-ctx.Done()
		stopped.Add(1)
		return "", "", ctx.Err()
	})
	for range maxEventsInFlight + 5 {
		peer.sendEvent("e", encoded("x"))
	}
	expectSignal(t, full, "the events were not handled at once")
	_ = peer.conn.Close()
	// The client reconnects only after the session and its events ended.
	relay.accept(t)
	if got := running.Load(); got != maxEventsInFlight || stopped.Load() != got {
		t.Fatalf("handled %d and stopped %d events, want %d", got, stopped.Load(), maxEventsInFlight)
	}
}
