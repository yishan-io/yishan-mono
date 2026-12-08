package relay

import (
	"errors"
	"sync"
	"testing"
	"time"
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
	relay := newFakeRelay(t)
	tokens := &fakeTokens{}
	client := NewClient(ClientConfig{
		Session: tokens, Enabled: true, URL: relay.url, Server: noopServer(), RemoteAccess: true,
	})
	runClient(t, client)

	// Signed out, the client waits; the first retry would come only after
	// reconnectInitialDelay, so a dial within testTimeout comes from the sign-in.
	waitForState(t, client, StateSignedOut)
	tokens.set(true)
	peer := relay.accept(t)

	tokens.set(false)
	expectPeerClosed(t, peer, "the relay session was not closed at sign-out")
	waitForState(t, client, StateSignedOut)
}

// expectPeerClosed reads until the daemon closes the relay connection.
func expectPeerClosed(t *testing.T, peer *relayPeer, failure string) {
	t.Helper()
	_ = peer.conn.SetReadDeadline(time.Now().Add(testTimeout))
	for {
		if _, _, err := peer.conn.ReadMessage(); err != nil {
			if isTimeout(err) {
				t.Fatal(failure)
			}
			return
		}
	}
}

func waitForState(t *testing.T, client *Client, want State) {
	t.Helper()
	deadline := time.Now().Add(testTimeout)
	for client.Status().Snapshot().State != want {
		if time.Now().After(deadline) {
			t.Fatalf("state = %q, want %q", client.Status().Snapshot().State, want)
		}
		time.Sleep(5 * time.Millisecond)
	}
}
