package relay

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/gorilla/websocket"

	"yishan/apps/cli/internal/rpc"
)

// fakeTokens is a TokenSource the test signs in and out.
type fakeTokens struct {
	mu       sync.Mutex
	signedIn bool
	changed  chan struct{}
}

func (f *fakeTokens) APIConfigured() bool {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.signedIn
}

func (f *fakeTokens) EnsureFreshAccessToken() (string, string, error) {
	if !f.APIConfigured() {
		return "", "", errors.New("not authenticated")
	}
	return "token", time.Now().Add(time.Hour).UTC().Format(time.RFC3339), nil
}

func (f *fakeTokens) AuthChanged() <-chan struct{} {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.changed == nil {
		f.changed = make(chan struct{})
	}
	return f.changed
}

func (f *fakeTokens) set(signedIn bool) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.signedIn = signedIn
	if f.changed != nil {
		close(f.changed)
		f.changed = nil
	}
}

func TestClient_Run_ConnectsAtSignInAndClosesAtSignOut(t *testing.T) {
	upgrader := websocket.Upgrader{CheckOrigin: func(_ *http.Request) bool { return true }}
	peerConnected := make(chan struct{}, 1)
	peerClosed := make(chan struct{}, 1)
	server := httptest.NewServer(http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		conn, err := upgrader.Upgrade(writer, request, nil)
		if err != nil {
			return
		}
		defer conn.Close()
		peerConnected <- struct{}{}
		_, _, _ = conn.ReadMessage()
		peerClosed <- struct{}{}
	}))
	defer server.Close()

	tokens := &fakeTokens{}
	client := NewClient(ClientConfig{
		Session: tokens,
		URL:     "ws" + strings.TrimPrefix(server.URL, "http"),
		Server: rpc.NewServer(rpc.HandlerFunc(
			func(context.Context, *rpc.Connection, string, json.RawMessage) (any, error) { return nil, nil },
		)),
	})
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go client.Run(ctx)

	// Signed out, the client waits; the first retry would come only after
	// reconnectInitialDelay, so a dial within a second comes from the sign-in.
	time.Sleep(100 * time.Millisecond)
	tokens.set(true)
	expectSignal(t, peerConnected, "the relay was not dialed right after sign-in")

	tokens.set(false)
	expectSignal(t, peerClosed, "the relay session was not closed at sign-out")
}

func expectSignal(t *testing.T, signal <-chan struct{}, failure string) {
	t.Helper()
	select {
	case <-signal:
	case <-time.After(time.Second):
		t.Fatal(failure)
	}
}
