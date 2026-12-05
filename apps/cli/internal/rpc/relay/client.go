package relay

import (
	"context"
	"fmt"
	"io"
	"math/rand"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/gorilla/websocket"
	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/cloudapi"
	"yishan/apps/cli/internal/platform/version"
	"yishan/apps/cli/internal/rpc"
)

const (
	reconnectInitialDelay = 2 * time.Second
	reconnectMaxDelay     = 30 * time.Second

	// tokenEarlyRefreshWindow refreshes the token this long before it expires.
	tokenEarlyRefreshWindow = 60 * time.Second
)

// TokenSource supplies user authentication for the relay connection.
type TokenSource interface {
	APIConfigured() bool
	EnsureFreshAccessToken() (accessToken, expiresAt string, err error)
	// AuthChanged is closed at the next sign-in or sign-out.
	AuthChanged() <-chan struct{}
}

// ClientConfig wires the relay client. Server handles incoming JSON-RPC and
// binary terminal frames on the relay connection (remote control).
type ClientConfig struct {
	Session     TokenSource
	NodeID      string
	URL         string
	StaticToken string
	Server      *rpc.Server
	// OnConnected receives a coalesced notification for each successful relay connection.
	// It must return when ctx is canceled.
	OnConnected func(ctx context.Context)
}

// Client is the relay WebSocket client: the reconnect loop, the per-session
// read loop, the connection handle, and the connection status. It is the single owner of the relay connection state.
type Client struct {
	runtime     TokenSource
	nodeID      string
	url         string
	staticToken string
	server      *rpc.Server
	onConnected func(context.Context)
	status      *Status
}

// NewClient creates a relay client. The reconnect loop starts via Run.
func NewClient(cfg ClientConfig) *Client {
	return &Client{
		runtime:     cfg.Session,
		nodeID:      cfg.NodeID,
		url:         cfg.URL,
		staticToken: cfg.StaticToken,
		server:      cfg.Server,
		onConnected: cfg.OnConnected,
		status:      NewStatus(cfg.URL != "", cfg.URL),
	}
}

// Status exposes the relay connection status (health checks, CLI display).
func (c *Client) Status() *Status {
	return c.status
}

// Run runs the reconnect loop until ctx is cancelled. It fetches the user's
// access token, dials the relay, runs one session per successful dial, and reconnects with
// exponential backoff on failure.
func (c *Client) Run(ctx context.Context) {
	endpoint, err := normalizeWSURL(c.url)
	if err != nil {
		log.Warn().Err(err).Str("relay_url", c.url).Msg("invalid relay url; relay client disabled")
		c.status.setDisconnected("invalid relay url: " + err.Error())
		return
	}

	var cachedToken string
	var cachedTokenExpiry time.Time

	// Static token provided (local dev) — use it directly, skip the API.
	if c.staticToken != "" {
		cachedToken = c.staticToken
		cachedTokenExpiry = time.Now().Add(365 * 24 * time.Hour) // effectively never expires
	}

	notifier := newConnectionNotifier(ctx, c.onConnected)
	defer notifier.wait()

	delay := reconnectInitialDelay
	loggedWaitingForLogin := false
	for {
		select {
		case <-ctx.Done():
			log.Debug().Msg("relay client loop stopped")
			return
		default:
		}

		// Taken before the credentials are read, so a sign-in after the read ends the wait below.
		changed := c.authChanged()
		if c.staticToken == "" && (c.runtime == nil || !c.runtime.APIConfigured()) {
			// Running without login is a normal state (e.g. a remote daemon):
			// say so once instead of warning on every retry.
			if !loggedWaitingForLogin {
				log.Info().Msg("relay client idle until login")
				loggedWaitingForLogin = true
			}
			c.status.setDisconnected("waiting for API credentials")
			if !pause(ctx, &delay, changed) {
				return
			}
			continue
		}

		loggedWaitingForLogin = false

		// Reuse the cached token if it is still valid; only fetch a fresh one
		// when the token is missing or about to expire.
		now := time.Now()
		if c.staticToken == "" && (cachedToken == "" || now.After(cachedTokenExpiry.Add(-tokenEarlyRefreshWindow))) {
			token, expiry, err := c.accessToken()
			if err != nil {
				log.Warn().Err(err).Str("nodeId", c.nodeID).Msg("relay access token unavailable")
				c.status.setDisconnected("access token unavailable: " + err.Error())
				if !pause(ctx, &delay, changed) {
					return
				}
				continue
			}
			cachedToken = token
			cachedTokenExpiry = expiry
		}

		endpointWithMetadata := appendClientMetadata(endpoint, c.nodeID)
		headers := http.Header{}
		headers.Set("Authorization", "Bearer "+cachedToken)
		conn, resp, err := websocket.DefaultDialer.DialContext(ctx, endpointWithMetadata, headers)
		if err != nil {
			statusCode := 0
			responseBody := ""
			if resp != nil {
				statusCode = resp.StatusCode
				if resp.Body != nil {
					body, readErr := io.ReadAll(io.LimitReader(resp.Body, 2048))
					_ = resp.Body.Close()
					if readErr == nil {
						responseBody = strings.TrimSpace(string(body))
					}
				}
			}

			logWarn := log.Warn().Err(err).Str("relay_url", endpointWithMetadata)
			if statusCode > 0 {
				logWarn = logWarn.Int("status", statusCode)
			}
			if responseBody != "" {
				logWarn = logWarn.Str("response_body", responseBody)
			}
			logWarn.Msg("relay websocket dial failed")
			c.status.setDisconnected("dial failed: " + err.Error())
			if !pause(ctx, &delay, changed) {
				return
			}
			continue
		}

		log.Info().
			Str("relay_url", endpointWithMetadata).
			Str("nodeId", c.nodeID).
			Str("daemonVersion", version.Version).
			Msg("relay websocket connected")
		delay = reconnectInitialDelay
		// Invalidate the cached token after a successful session ends so the
		// next reconnect always gets a fresh token.
		cachedToken = ""
		c.status.setConnected(time.Now().UTC())
		notifier.notify()

		sessionCtx, endSession := context.WithCancel(ctx)
		go c.endOnSignOut(sessionCtx, endSession)
		c.runSession(sessionCtx, conn)
		endSession()
		c.status.setDisconnected("session ended")
	}
}

// accessToken returns the user's access token, refreshing it first when it is
// about to expire. The relay authenticates nodes with this token plus the
// nodeId query parameter, so the node never registers with the API.
func (c *Client) accessToken() (string, time.Time, error) {
	token, expiresAt, err := c.runtime.EnsureFreshAccessToken()
	if err != nil {
		return "", time.Time{}, fmt.Errorf("get access token: %w", err)
	}
	expiry, ok := cloudapi.ParseExpiry(expiresAt)
	if !ok {
		// Without a known expiry, check again on the next reconnect window.
		expiry = time.Now().Add(5 * time.Minute)
	}
	return token, expiry, nil
}

// authChanged returns the channel that is closed at the next sign-in or
// sign-out, or nil, which never fires, when the token is static.
func (c *Client) authChanged() <-chan struct{} {
	if c.staticToken != "" || c.runtime == nil {
		return nil
	}
	return c.runtime.AuthChanged()
}

// pause waits out the reconnect delay and returns false once ctx ends. A
// sign-in or sign-out ends the wait at once and starts the delays over.
func pause(ctx context.Context, delay *time.Duration, changed <-chan struct{}) bool {
	timer := time.NewTimer(*delay)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return false
	case <-changed:
		*delay = reconnectInitialDelay
	case <-timer.C:
		*delay = nextDelay(*delay)
	}
	return true
}

// endOnSignOut ends the relay session when the user signs out. It returns
// when ctx ends.
func (c *Client) endOnSignOut(ctx context.Context, end context.CancelFunc) {
	for {
		changed := c.authChanged()
		if changed == nil {
			return
		}
		// Read after taking the channel, so a sign-out in between is not missed.
		if !c.runtime.APIConfigured() {
			log.Info().Msg("signed out; closing the relay session")
			end()
			return
		}
		select {
		case <-ctx.Done():
			return
		case <-changed:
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

// connectionNotifier serializes successful-connection callbacks and retains at
// most one pending notification while a callback is in progress.
type connectionNotifier struct {
	callback      func(context.Context)
	notifications chan struct{}
	done          chan struct{}
}

func newConnectionNotifier(ctx context.Context, callback func(context.Context)) *connectionNotifier {
	notifier := &connectionNotifier{
		callback:      callback,
		notifications: make(chan struct{}, 1),
		done:          make(chan struct{}),
	}
	if callback == nil {
		close(notifier.done)
		return notifier
	}
	go notifier.run(ctx)
	return notifier
}

func (n *connectionNotifier) notify() {
	if n.callback == nil {
		return
	}
	select {
	case n.notifications <- struct{}{}:
	default:
	}
}

func (n *connectionNotifier) run(ctx context.Context) {
	defer close(n.done)
	for {
		select {
		case <-ctx.Done():
			return
		case <-n.notifications:
			n.callback(ctx)
		}
	}
}

func (n *connectionNotifier) wait() {
	<-n.done
}
