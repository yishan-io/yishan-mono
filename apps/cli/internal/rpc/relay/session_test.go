package relay

import (
	"context"
	"sync"
	"testing"
	"time"

	"github.com/gorilla/websocket"

	"yishan/apps/cli/internal/rpc"
	relayprotocol "yishan/packages/relay-protocol-go"
)

type nameParams struct {
	Name string `json:"name"`
}

// sessionHarness is a relay client with remote test methods: "test.echo",
// "test.subscribe" (keeps the caller's connection so the test can notify it),
// "test.slow" (blocks until release), and the local-only "test.local".
type sessionHarness struct {
	peer    *relayPeer
	release chan struct{}

	mu          sync.Mutex
	subscribers map[string]*rpc.Connection
	closed      chan string
	binary      chan binaryFrame
}

func newSessionHarness(t *testing.T, maxInFlight int) *sessionHarness {
	t.Helper()
	h := &sessionHarness{
		release: make(chan struct{}), subscribers: make(map[string]*rpc.Connection), closed: make(chan string, 8),
		binary: make(chan binaryFrame, 8),
	}
	t.Cleanup(func() { close(h.release) })
	router := rpc.NewRouter()
	rpc.Register(router, "test.echo", func(_ context.Context, p nameParams) (string, error) {
		return p.Name, nil
	}, rpc.AllowRemote)
	rpc.RegisterConn(router, "test.subscribe", h.subscribe, rpc.AllowRemote)
	rpc.Register(router, "test.slow", func(ctx context.Context, p nameParams) (string, error) {
		<-h.release
		return p.Name, nil
	}, rpc.AllowRemote)
	rpc.Register(router, "test.local", func(_ context.Context, p nameParams) (string, error) {
		return p.Name, nil
	})
	server := rpc.NewServer(router)
	server.MaxInFlightPerConnection = maxInFlight
	server.BinaryFrameHandler = binaryRecorder{frames: h.binary}
	relay := newFakeRelay(t)
	startClient(t, relay, server)
	h.peer = relay.accept(t)
	return h
}

func (h *sessionHarness) subscribe(_ context.Context, connection *rpc.Connection, p nameParams) (bool, error) {
	h.mu.Lock()
	h.subscribers[p.Name] = connection
	h.mu.Unlock()
	connection.AddCloseHook(func() { h.closed <- p.Name })
	return true, nil
}

func (h *sessionHarness) notify(t *testing.T, name string) {
	t.Helper()
	h.mu.Lock()
	connection := h.subscribers[name]
	h.mu.Unlock()
	if err := connection.Notify("test.event", nameParams{Name: name}); err != nil {
		t.Fatalf("notify %s: %v", name, err)
	}
}

func (h *sessionHarness) call(clientID, id, method, name string) {
	h.peer.send(relayprotocol.KindMsg, clientID,
		`{"jsonrpc":"2.0","id":"`+id+`","method":"`+method+`","params":{"name":"`+name+`"}}`)
}

// binaryFrame is one terminal frame that reached the binary handler.
type binaryFrame struct {
	connection *rpc.Connection
	opcode     byte
	sessionID  string
	data       []byte
}

type binaryRecorder struct{ frames chan<- binaryFrame }

func (b binaryRecorder) HandleBinaryFrame(connection *rpc.Connection, opcode byte, sessionID string, payload []byte) {
	_, _, data, _ := relayprotocol.DecodeBinaryFrame(payload)
	b.frames <- binaryFrame{connection: connection, opcode: opcode, sessionID: sessionID, data: data}
}

func TestSession_ClientsGetOnlyTheirOwnRepliesAndEvents(t *testing.T) {
	h := newSessionHarness(t, 0)
	h.peer.send(relayprotocol.KindOpen, "c_a", "")
	h.peer.send(relayprotocol.KindOpen, "c_b", "")
	for _, clientID := range []string{"c_a", "c_b"} {
		h.call(clientID, "sub-"+clientID, "test.subscribe", clientID)
		envelope := h.peer.next()
		if envelope.ClientID != clientID || string(decodeReply(t, envelope).ID) != `"sub-`+clientID+`"` {
			t.Fatalf("subscribe reply for %s = %+v", clientID, envelope)
		}
	}

	h.call("c_b", "echo-b", "test.echo", "from b")
	h.notify(t, "c_a")
	h.call("c_a", "echo-a", "test.echo", "from a")
	h.notify(t, "c_b")

	got := map[string][]string{}
	for range 4 {
		envelope := h.peer.next()
		message := decodeReply(t, envelope)
		got[envelope.ClientID] = append(
			got[envelope.ClientID],
			message.Method+string(message.ID)+string(message.Result),
		)
	}
	assertMessages(t, got["c_a"], `test.event`, `"echo-a""from a"`)
	assertMessages(t, got["c_b"], `test.event`, `"echo-b""from b"`)
}

func assertMessages(t *testing.T, got []string, want ...string) {
	t.Helper()
	seen := map[string]bool{}
	for _, message := range got {
		seen[message] = true
	}
	for _, message := range want {
		if !seen[message] || len(got) != len(want) {
			t.Fatalf("messages = %q, want %q", got, want)
		}
	}
}

func TestSession_SlowRequestDoesNotBlockOtherClient(t *testing.T) {
	h := newSessionHarness(t, 0)
	h.peer.send(relayprotocol.KindOpen, "c_slow", "")
	h.peer.send(relayprotocol.KindOpen, "c_fast", "")
	h.call("c_slow", "1", "test.slow", "slow")
	h.call("c_fast", "2", "test.echo", "fast")

	envelope := h.peer.next()
	if envelope.ClientID != "c_fast" || string(decodeReply(t, envelope).Result) != `"fast"` {
		t.Fatalf("first reply = %+v, want the fast client's", envelope)
	}
}

func TestSession_FullClientGetsBusyReply(t *testing.T) {
	h := newSessionHarness(t, 1)
	h.peer.send(relayprotocol.KindOpen, "c_a", "")
	h.call("c_a", "1", "test.slow", "slow")
	// The first request may not hold its slot yet; retry until the busy reply.
	deadline := time.Now().Add(testTimeout)
	for {
		h.call("c_a", "2", "test.slow", "again")
		message := decodeReply(t, h.peer.next())
		if message.Error != nil && message.Error.Code == rpc.CodeServerError && string(message.ID) == `"2"` {
			return
		}
		if time.Now().After(deadline) {
			t.Fatalf("reply = %+v, want a busy error", message)
		}
	}
}

func TestSession_LocalMethodIsForbiddenOverTheRelay(t *testing.T) {
	h := newSessionHarness(t, 0)
	h.peer.send(relayprotocol.KindOpen, "c_a", "")
	h.call("c_a", "1", "test.local", "x")
	message := decodeReply(t, h.peer.next())
	if message.Error == nil || message.Error.Code != rpc.CodeForbidden {
		t.Fatalf("reply = %+v, want forbidden", message)
	}
}

func (h *sessionHarness) sendBinary(t *testing.T, clientID, sessionID, data string) {
	t.Helper()
	frame, err := relayprotocol.EncodeClientBinary(
		clientID, relayprotocol.EncodeBinaryFrame(relayprotocol.BinaryFrameOpcodeInput, sessionID, []byte(data)),
	)
	if err != nil {
		t.Fatal(err)
	}
	if err := h.peer.conn.WriteMessage(websocket.BinaryMessage, frame); err != nil {
		t.Fatal(err)
	}
}

func TestSession_BinaryFramesReachTheHandlerOnTheClientsConnection(t *testing.T) {
	h := newSessionHarness(t, 0)
	for _, clientID := range []string{"c_a", "c_b"} {
		h.peer.send(relayprotocol.KindOpen, clientID, "")
		h.call(clientID, "sub", "test.subscribe", clientID)
		h.peer.next()
	}
	// A frame for a client the relay never opened is dropped.
	h.sendBinary(t, "c_x", "session", "dropped")
	h.sendBinary(t, "c_b", "session", "ls\n")

	select {
	case frame := <-h.binary:
		h.mu.Lock()
		want := h.subscribers["c_b"]
		h.mu.Unlock()
		if frame.connection != want || frame.sessionID != "session" || string(frame.data) != "ls\n" ||
			frame.opcode != relayprotocol.BinaryFrameOpcodeInput {
			t.Fatalf("frame = %+v, want input %q for session on c_b's connection", frame, "ls\n")
		}
	case <-time.After(5 * time.Second):
		t.Fatal("the binary frame did not reach the handler")
	}
	select {
	case frame := <-h.binary:
		t.Fatalf("unexpected frame %+v", frame)
	case <-time.After(50 * time.Millisecond):
	}
}

func TestSession_CloseEnvelopeClosesOnlyThatClient(t *testing.T) {
	h := newSessionHarness(t, 0)
	for _, clientID := range []string{"c_a", "c_b"} {
		h.peer.send(relayprotocol.KindOpen, clientID, "")
		h.call(clientID, "1", "test.subscribe", clientID)
		h.peer.next()
	}
	h.peer.send(relayprotocol.KindClose, "c_a", "")
	if got := waitClosed(t, h); got != "c_a" {
		t.Fatalf("closed %q, want c_a", got)
	}
	h.call("c_b", "2", "test.echo", "still here")
	if got := string(decodeReply(t, h.peer.next()).Result); got != `"still here"` {
		t.Fatalf("result = %s", got)
	}
}

func TestSession_RelayDisconnectClosesEveryClient(t *testing.T) {
	h := newSessionHarness(t, 0)
	for _, clientID := range []string{"c_a", "c_b"} {
		h.peer.send(relayprotocol.KindOpen, clientID, "")
		h.call(clientID, "1", "test.subscribe", clientID)
		h.peer.next()
	}
	_ = h.peer.conn.Close()
	closed := map[string]bool{waitClosed(t, h): true, waitClosed(t, h): true}
	if !closed["c_a"] || !closed["c_b"] {
		t.Fatalf("closed = %v, want both clients", closed)
	}
}

func waitClosed(t *testing.T, h *sessionHarness) string {
	t.Helper()
	select {
	case name := <-h.closed:
		return name
	case <-time.After(testTimeout):
		t.Fatal("a client connection was not closed")
		return ""
	}
}
