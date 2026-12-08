package relay

import (
	"context"
	"sync"
	"time"

	"yishan/apps/cli/internal/rpc"
)

// State tells whether the relay is connected, and if not, why.
type State string

// Relay states.
const (
	// StateDisabled: this daemon runs without a relay.
	StateDisabled State = "disabled"
	// StateOff: remote access is turned off.
	StateOff State = "off"
	// StateSignedOut: remote access is on, but nobody is signed in.
	StateSignedOut State = "signedOut"
	// StateConnecting: the client is (re)connecting; LastError says why the
	// last attempt failed.
	StateConnecting State = "connecting"
	// StateConnected: the relay connection is up.
	StateConnected State = "connected"
)

// Status holds the current state of the relay connection, safe for concurrent
// reads. Owned by the Client; the daemon exposes its Snapshot to health checks.
type Status struct {
	mu           sync.RWMutex
	enabled      bool
	url          string
	remoteAccess bool
	state        State
	connectedAt  *time.Time
	lastError    string
	lastErrorAt  *time.Time
}

func newStatus(enabled bool, relayURL string, remoteAccess bool) *Status {
	status := &Status{enabled: enabled, url: relayURL, remoteAccess: remoteAccess, state: StateConnecting}
	if !enabled {
		status.state = StateDisabled
	} else if !remoteAccess {
		status.state = StateOff
	}
	return status
}

func (s *Status) setConnected(at time.Time) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.state = StateConnected
	s.connectedAt = &at
	s.lastError = ""
	s.lastErrorAt = nil
}

func (s *Status) setDisconnected(errMsg string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.state = StateConnecting
	s.connectedAt = nil
	if errMsg != "" {
		s.lastError = errMsg
		now := time.Now().UTC()
		s.lastErrorAt = &now
	}
}

// setIdle records that the client does not try to connect: remote access is
// off, or nobody is signed in. Earlier errors no longer apply.
func (s *Status) setIdle(state State) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.state = state
	s.connectedAt = nil
	s.lastError = ""
	s.lastErrorAt = nil
}

func (s *Status) setRemoteAccess(on bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.remoteAccess = on
	if !s.enabled {
		return
	}
	if !on {
		s.state, s.connectedAt, s.lastError, s.lastErrorAt = StateOff, nil, "", nil
	} else if s.state == StateOff {
		s.state = StateConnecting
	}
}

// ConnectionStatus is a read-only copy of the relay status for serialisation.
type ConnectionStatus struct {
	// Enabled is false when this daemon runs without a relay.
	Enabled bool   `json:"enabled"`
	URL     string `json:"url"`
	// RemoteAccess is the user's setting.
	RemoteAccess bool    `json:"remoteAccess"`
	State        State   `json:"state"`
	Connected    bool    `json:"connected"`
	ConnectedAt  *string `json:"connectedAt,omitempty"`
	LastError    *string `json:"lastError,omitempty"`
	LastErrorAt  *string `json:"lastErrorAt,omitempty"`
}

// Snapshot returns a read-only copy of the relay status.
func (s *Status) Snapshot() ConnectionStatus {
	s.mu.RLock()
	defer s.mu.RUnlock()

	snap := ConnectionStatus{
		Enabled:      s.enabled,
		URL:          s.url,
		RemoteAccess: s.remoteAccess,
		State:        s.state,
		Connected:    s.state == StateConnected,
	}
	if s.connectedAt != nil {
		t := s.connectedAt.UTC().Format(time.RFC3339)
		snap.ConnectedAt = &t
	}
	if s.lastError != "" {
		lastError := s.lastError
		snap.LastError = &lastError
	}
	if s.lastErrorAt != nil {
		t := s.lastErrorAt.UTC().Format(time.RFC3339)
		snap.LastErrorAt = &t
	}
	return snap
}

// Register binds the relay status and remote access methods. A nil client,
// as for the method table, reports a disabled relay.
func (c *Client) Register(router *rpc.Router) {
	rpc.RegisterNoParams(router, rpc.MethodAppRelayStatus, func(context.Context) (ConnectionStatus, error) {
		if c == nil {
			return ConnectionStatus{State: StateDisabled}, nil
		}
		return c.status.Snapshot(), nil
	})
	rpc.Register(router, rpc.MethodAppSetRemoteAccess,
		func(ctx context.Context, params SetRemoteAccessParams) (ConnectionStatus, error) {
			if c == nil {
				return ConnectionStatus{State: StateDisabled}, nil
			}
			if err := c.SetRemoteAccess(ctx, params.Enabled); err != nil {
				return ConnectionStatus{}, err
			}
			return c.status.Snapshot(), nil
		})
}
