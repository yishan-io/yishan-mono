package relay

import (
	"context"
	"errors"
	"testing"
	"time"
)

// savedSettings records what the client saves.
type savedSettings struct {
	saved []bool
	err   error
}

func (s *savedSettings) SaveRemoteAccess(_ context.Context, enabled bool) error {
	if s.err != nil {
		return s.err
	}
	s.saved = append(s.saved, enabled)
	return nil
}

func TestClient_RemoteAccess_OffDoesNotConnectAndToggleActsAtOnce(t *testing.T) {
	relay := newFakeRelay(t)
	tokens := &fakeTokens{signedIn: true}
	settings := &savedSettings{}
	client := NewClient(ClientConfig{
		Session: tokens, Enabled: true, URL: relay.url, Server: noopServer(), Settings: settings,
	})
	runClient(t, client)

	waitForState(t, client, StateOff)
	select {
	case <-relay.dials:
		t.Fatal("the relay was dialed while remote access is off")
	case <-time.After(100 * time.Millisecond):
	}

	if err := client.SetRemoteAccess(context.Background(), true); err != nil {
		t.Fatal(err)
	}
	peer := relay.accept(t)
	waitForState(t, client, StateConnected)

	if err := client.SetRemoteAccess(context.Background(), false); err != nil {
		t.Fatal(err)
	}
	expectPeerClosed(t, peer, "the relay session was not closed when remote access was turned off")
	waitForState(t, client, StateOff)
	if len(settings.saved) != 2 || !settings.saved[0] || settings.saved[1] {
		t.Fatalf("saved = %v, want [true false]", settings.saved)
	}
}

func TestClient_SetRemoteAccess_KeepsStateWhenSaveFails(t *testing.T) {
	client := NewClient(ClientConfig{
		Enabled: true, URL: "ws://relay.invalid", Server: noopServer(),
		Settings: &savedSettings{err: errors.New("disk full")},
	})
	if err := client.SetRemoteAccess(context.Background(), true); err == nil {
		t.Fatal("SetRemoteAccess succeeded although the setting was not saved")
	}
	if got := client.Status().Snapshot(); got.RemoteAccess || got.State != StateOff {
		t.Fatalf("status = %+v, want remote access off", got)
	}
}

func TestNewClient_InitialState(t *testing.T) {
	for _, tc := range []struct {
		name string
		cfg  ClientConfig
		want State
	}{
		{"no relay", ClientConfig{Enabled: false, URL: "ws://relay", RemoteAccess: true}, StateDisabled},
		{"no relay url", ClientConfig{Enabled: true, RemoteAccess: true}, StateDisabled},
		{"remote access off", ClientConfig{Enabled: true, URL: "ws://relay"}, StateOff},
		{"remote access on", ClientConfig{Enabled: true, URL: "ws://relay", RemoteAccess: true}, StateConnecting},
		{"dev token counts as on", ClientConfig{Enabled: true, URL: "ws://relay", StaticToken: "t"}, StateConnecting},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got := NewClient(tc.cfg).Status().Snapshot().State; got != tc.want {
				t.Fatalf("state = %q, want %q", got, tc.want)
			}
		})
	}
}
