// Package netproxy is a proxy on this computer that asks, for each request,
// whether its client may reach the domain. It reads only the domain: HTTPS
// and SSH pass through as they are. Each client has its own credentials, so
// the proxy knows whose request it is and other programs cannot use it.
package netproxy

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/rs/zerolog/log"
)

const (
	// headerTimeout bounds the wait for a client's request.
	headerTimeout = 30 * time.Second
	// RefusedPath answers a client with the domains refused to it since the
	// last time it asked, one per line. A client asks the proxy itself, with
	// its credentials as Basic authorization.
	RefusedPath = "/refused"
)

// Check reports whether a client may reach host, a domain or an IP address
// as the client wrote it. An error refuses it too.
type Check func(ctx context.Context, host string) (allowed bool, err error)

// Proxy serves the clients. It listens from the first one on.
type Proxy struct {
	upstream upstream

	mu       sync.Mutex
	closed   bool
	listener net.Listener
	server   *http.Server
	clients  map[string]*Client // by user name
}

// New builds a proxy that passes requests on as env says, the proxy
// variables of the user (HTTPS_PROXY, NO_PROXY and so on).
func New(env func(key string) string) *Proxy {
	return &Proxy{upstream: newUpstream(env), clients: map[string]*Client{}}
}

// Client is one user of the proxy.
type Client struct {
	proxy       *Proxy
	check       Check
	name, token string
	address     string
	ctx         context.Context // ends with the client
	cancel      context.CancelFunc

	mu      sync.Mutex
	conns   map[net.Conn]struct{}
	refused []string // since the last call of TakeRefused
}

// Open adds a client. Close ends it.
func (p *Proxy) Open(check Check) (*Client, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.closed {
		return nil, net.ErrClosed
	}
	if err := p.listenLocked(); err != nil {
		return nil, err
	}
	ctx, cancel := context.WithCancel(context.Background())
	client := &Client{
		proxy: p, check: check, name: rand.Text(), token: rand.Text(), address: p.listener.Addr().String(),
		ctx: ctx, cancel: cancel, conns: map[net.Conn]struct{}{},
	}
	p.clients[client.name] = client
	return client, nil
}

func (p *Proxy) listenLocked() error {
	if p.listener != nil {
		return nil
	}
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return fmt.Errorf("start the network proxy: %w", err)
	}
	p.listener = listener
	p.server = &http.Server{Handler: p, ReadHeaderTimeout: headerTimeout}
	go func() { // ends with Close
		if err := p.server.Serve(listener); err != http.ErrServerClosed {
			log.Warn().Err(err).Msg("network proxy ended")
		}
	}()
	return nil
}

// Close ends every client and stops listening.
func (p *Proxy) Close() {
	p.mu.Lock()
	p.closed = true
	server := p.server
	clients := p.clients
	p.clients = map[string]*Client{}
	p.mu.Unlock()
	for _, client := range clients {
		client.Close()
	}
	if server != nil {
		_ = server.Close() // ends the listener and idle connections; nothing to report
		p.upstream.transport.CloseIdleConnections()
	}
}

// URL is the proxy's address with the client's credentials.
func (c *Client) URL() string {
	return (&url.URL{Scheme: "http", User: url.UserPassword(c.name, c.token), Host: c.address}).String()
}

// Close refuses the client from now on and ends its connections. A nil Client
// has none.
func (c *Client) Close() {
	if c == nil {
		return
	}
	c.proxy.mu.Lock()
	delete(c.proxy.clients, c.name)
	c.proxy.mu.Unlock()
	c.mu.Lock()
	defer c.mu.Unlock()
	c.cancel()
	for conn := range c.conns {
		_ = conn.Close() // the tunnel reports it
	}
	clear(c.conns)
}

// TakeRefused returns the domains refused since the last call, each once. A
// nil Client has none.
func (c *Client) TakeRefused() []string {
	if c == nil {
		return nil
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	refused := c.refused
	c.refused = nil
	return refused
}

// hold ties conn to the client, and reports false when the client ended.
func (c *Client) hold(conn net.Conn) bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.ctx.Err() != nil {
		return false
	}
	c.conns[conn] = struct{}{}
	return true
}

func (c *Client) drop(conn net.Conn) {
	c.mu.Lock()
	defer c.mu.Unlock()
	delete(c.conns, conn)
}

// authenticate finds the client a header's Basic credentials name.
func (p *Proxy) authenticate(header string) *Client {
	encoded, isBasic := strings.CutPrefix(header, "Basic ")
	if !isBasic {
		return nil
	}
	decoded, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil {
		return nil
	}
	name, token, _ := strings.Cut(string(decoded), ":")
	p.mu.Lock()
	client := p.clients[name]
	p.mu.Unlock()
	if client == nil || subtle.ConstantTimeCompare([]byte(token), []byte(client.token)) != 1 {
		return nil
	}
	return client
}
