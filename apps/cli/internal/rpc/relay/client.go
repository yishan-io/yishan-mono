package relay

import (
	"context"
	"fmt"
	"io"
	"math/rand"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/gorilla/websocket"
	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/platform/version"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/rpc/relay/protocol"
)

const (
	reconnectInitialDelay = 2 * time.Second
	reconnectMaxDelay     = 30 * time.Second
)

// TokenSource supplies user authentication for the relay connection.
type TokenSource interface {
	APIConfigured() bool
	EnsureFreshAccessToken() (accessToken, expiresAt string, err error)
	// AuthChanged is closed at the next sign-in or sign-out.
	AuthChanged() <-chan struct{}
}

// ClientConfig wires the relay client. Server handles the JSON-RPC requests
// of the clients that reach this daemon through the relay.
type ClientConfig struct {
	Session TokenSource
	NodeID  string
	// Enabled is false when this daemon runs without a relay at all.
	Enabled     bool
	URL         string
	StaticToken string
	Server      *rpc.Server
	// Settings keeps the remote access setting; RemoteAccess is its stored
	// value at start.
	Settings     SettingStore
	RemoteAccess bool
	// OnConnected receives a coalesced notification for each successful relay connection.
	// It must return when ctx is canceled.
	OnConnected func(ctx context.Context)
	// OnEvent takes the webhook events the relay forwards. Without it they
	// are dropped.
	OnEvent EventHandler
}

// Client is the relay WebSocket client: the reconnect loop, the per-session
// read loop, the remote access switch, and the connection status. It is the
// single owner of the relay connection state.
type Client struct {
	runtime     TokenSource
	nodeID      string
	url         string
	staticToken string
	server      *rpc.Server
	settings    SettingStore
	access      *accessSwitch
	onConnected func(context.Context)
	onEvent     EventHandler
	status      *Status
	pingEvery   time.Duration
}

// NewClient creates a relay client. The reconnect loop starts via Run.
func NewClient(cfg ClientConfig) *Client {
	enabled := cfg.Enabled && cfg.URL != ""
	remoteAccess := cfg.RemoteAccess || cfg.StaticToken != ""
	return &Client{
		runtime:     cfg.Session,
		nodeID:      cfg.NodeID,
		url:         cfg.URL,
		staticToken: cfg.StaticToken,
		server:      cfg.Server,
		settings:    cfg.Settings,
		access:      newAccessSwitch(remoteAccess),
		onConnected: cfg.OnConnected,
		onEvent:     cfg.OnEvent,
		status:      newStatus(enabled, cfg.URL, remoteAccess),
		pingEvery:   pingInterval,
	}
}

// Status exposes the relay connection status (health checks, CLI display).
func (c *Client) Status() *Status {
	return c.status
}

// Run runs the reconnect loop until ctx is cancelled. While remote access is
// on and the user is signed in, it dials the relay, runs one session per
// successful dial, and reconnects with exponential backoff on failure.
func (c *Client) Run(ctx context.Context) {
	endpoint, err := normalizeWSURL(c.url)
	if err != nil {
		log.Warn().Err(err).Str("relay_url", c.url).Msg("invalid relay url; relay client disabled")
		c.status.setDisconnected("invalid relay url: " + err.Error())
		return
	}
	notifier := newConnectionNotifier(ctx, c.onConnected)
	defer notifier.wait()

	delay := reconnectInitialDelay
	for ctx.Err() == nil {
		// Taken before the state is read, so a change after the read ends the wait below.
		changed := c.changes()
		conn, ok := c.connect(ctx, endpoint)
		if !ok {
			if !pause(ctx, &delay, changed) {
				return
			}
			continue
		}
		delay = reconnectInitialDelay
		c.status.setConnected(time.Now().UTC())
		notifier.notify()

		sessionCtx, endSession := context.WithCancel(ctx)
		go c.endWhenNotReady(sessionCtx, endSession)
		c.runSession(sessionCtx, conn)
		endSession()
		c.status.setDisconnected("session ended")
	}
}

// connect dials the relay when remote access is on and the user is signed
// in. It records why it did not connect in the status.
func (c *Client) connect(ctx context.Context, endpoint string) (*websocket.Conn, bool) {
	if state := c.readiness(); state != StateConnecting {
		c.status.setIdle(state)
		return nil, false
	}
	token, err := c.accessToken()
	if err != nil {
		log.Warn().Err(err).Str("nodeId", c.nodeID).Msg("relay access token unavailable")
		c.status.setDisconnected("access token unavailable: " + err.Error())
		return nil, false
	}
	conn, err := c.dial(ctx, endpoint, token)
	if err != nil {
		c.status.setDisconnected("dial failed: " + err.Error())
		return nil, false
	}
	return conn, true
}

// readiness tells whether the client may connect now (StateConnecting), or
// why not. A static token (local dev) counts as remote access turned on.
func (c *Client) readiness() State {
	if c.staticToken != "" {
		return StateConnecting
	}
	if !c.access.enabled() {
		return StateOff
	}
	if c.runtime == nil || !c.runtime.APIConfigured() {
		return StateSignedOut
	}
	return StateConnecting
}

// accessToken returns the user's access token. The session refreshes it
// first when it is about to expire. The relay authenticates nodes with this
// token plus the nodeId query parameter.
func (c *Client) accessToken() (string, error) {
	if c.staticToken != "" {
		return c.staticToken, nil
	}
	token, _, err := c.runtime.EnsureFreshAccessToken()
	if err != nil {
		return "", fmt.Errorf("get access token: %w", err)
	}
	return token, nil
}

func (c *Client) dial(ctx context.Context, endpoint string, token string) (*websocket.Conn, error) {
	target := appendClientMetadata(endpoint, c.nodeID)
	headers := http.Header{}
	headers.Set("Authorization", "Bearer "+token)
	conn, resp, err := websocket.DefaultDialer.DialContext(ctx, target, headers)
	if err != nil {
		logDialFailure(err, target, resp)
		return nil, err
	}
	log.Info().
		Str("relay_url", target).
		Str("nodeId", c.nodeID).
		Str("daemonVersion", version.Version).
		Msg("relay websocket connected")
	return conn, nil
}

func logDialFailure(err error, target string, resp *http.Response) {
	event := log.Warn().Err(err).Str("relay_url", target)
	if resp != nil {
		event = event.Int("status", resp.StatusCode)
		if resp.Body != nil {
			body, readErr := io.ReadAll(io.LimitReader(resp.Body, 2048))
			_ = resp.Body.Close() // the body was only read for the log
			if readErr == nil && len(body) > 0 {
				event = event.Str("response_body", strings.TrimSpace(string(body)))
			}
		}
	}
	event.Msg("relay websocket dial failed")
}

// changes are the channels closed at the next change that can make the client
// connect or disconnect: sign-in or sign-out, and the remote access switch.
type changes struct {
	auth   <-chan struct{}
	access <-chan struct{}
}

func (c *Client) changes() changes {
	next := changes{access: c.access.changed()}
	if c.staticToken == "" && c.runtime != nil {
		next.auth = c.runtime.AuthChanged()
	}
	return next
}

// pause waits out the reconnect delay and returns false once ctx ends. A
// change ends the wait at once and starts the delays over.
func pause(ctx context.Context, delay *time.Duration, changed changes) bool {
	timer := time.NewTimer(*delay)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return false
	case <-changed.auth:
		*delay = reconnectInitialDelay
	case <-changed.access:
		*delay = reconnectInitialDelay
	case <-timer.C:
		*delay = nextDelay(*delay)
	}
	return true
}

// endWhenNotReady ends the relay session at sign-out or when remote access is
// turned off. It returns when ctx ends.
func (c *Client) endWhenNotReady(ctx context.Context, end context.CancelFunc) {
	for {
		// Read after taking the channels, so a change in between is not missed.
		changed := c.changes()
		if state := c.readiness(); state != StateConnecting {
			log.Info().Str("state", string(state)).Msg("closing the relay session")
			end()
			return
		}
		select {
		case <-ctx.Done():
			return
		case <-changed.auth:
		case <-changed.access:
		}
	}
}

// nextDelay doubles the current delay up to reconnectMaxDelay and adds ±25%
// jitter to prevent thundering-herd reconnects when multiple daemon nodes
// disconnect simultaneously.
func nextDelay(current time.Duration) time.Duration {
	next := current * 2
	if next > reconnectMaxDelay {
		next = reconnectMaxDelay
	}
	// Add ±25% jitter: jitter is in the range [-next/4, +next/4].
	jitter := time.Duration(rand.Int63n(int64(next/2))) - next/4
	result := next + jitter
	if result < reconnectInitialDelay {
		return reconnectInitialDelay
	}
	return result
}

func appendClientMetadata(endpoint string, nodeID string) string {
	parsed, err := url.Parse(endpoint)
	if err != nil {
		return endpoint
	}
	query := parsed.Query()
	if nodeID != "" {
		query.Set("nodeId", nodeID)
	}
	query.Set(protocol.QueryParam, strconv.Itoa(protocol.Version))
	if version.Version != "" {
		query.Set("version", version.Version)
	}
	parsed.RawQuery = query.Encode()
	return parsed.String()
}

func normalizeWSURL(raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return "", fmt.Errorf("empty relay url")
	}

	parsed, err := url.Parse(trimmed)
	if err != nil {
		return "", fmt.Errorf("parse relay url: %w", err)
	}

	switch parsed.Scheme {
	case "http":
		parsed.Scheme = "ws"
	case "https":
		parsed.Scheme = "wss"
	case "ws", "wss":
	default:
		return "", fmt.Errorf("unsupported relay url scheme %q", parsed.Scheme)
	}

	if parsed.Path == "" || parsed.Path == "/" {
		parsed.Path = "/ws"
	}

	return parsed.String(), nil
}
