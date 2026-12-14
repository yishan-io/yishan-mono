package netproxy

import (
	"context"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httputil"
	"regexp"
	"slices"
	"strings"
	"sync"

	"github.com/rs/zerolog/log"
)

// maxRefused bounds the domains kept for TakeRefused.
const maxRefused = 20

// directHeader asks for a connection that does not go through the user's own
// proxy. SSH sends it: it never used that proxy, which may refuse its port.
const directHeader = "Yishan-Direct"

// ServeHTTP answers one request of a client.
func (p *Proxy) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	isProxied := r.Method == http.MethodConnect || r.URL.IsAbs()
	header, status, challenge := "Proxy-Authorization", http.StatusProxyAuthRequired, "Proxy-Authenticate"
	if !isProxied {
		header, status, challenge = "Authorization", http.StatusUnauthorized, "WWW-Authenticate"
	}
	client := p.authenticate(r.Header.Get(header))
	if client == nil {
		// Git asks without credentials first, and again after this answer.
		w.Header().Set(challenge, `Basic realm="Yishan"`)
		http.Error(w, "Yishan's network proxy needs the credentials of a chat or run.", status)
		return
	}
	switch {
	case !isProxied && r.URL.Path == RefusedPath:
		_, _ = io.WriteString(w, strings.Join(client.TakeRefused(), "\n")) // the client left; nothing to report
	case !isProxied:
		http.NotFound(w, r)
	case !client.mayReach(w, r):
	case r.Method == http.MethodConnect:
		p.tunnel(w, r, client)
	default:
		p.forward(w, r, client)
	}
}

// mayReach asks the client's check, and answers a refused request.
func (c *Client) mayReach(w http.ResponseWriter, r *http.Request) bool {
	host := r.URL.Hostname()
	allowed, err := c.check(r.Context(), host)
	if allowed && err == nil {
		return true
	}
	reason := "Yishan blocked this domain: the user does not let agents reach it."
	if err != nil {
		log.Warn().Err(err).Msg("network proxy: check a domain")
		reason = "Yishan could not check this domain: " + err.Error()
	} else {
		c.noteRefused(strings.ToLower(host))
	}
	http.Error(w, reason, http.StatusForbidden)
	return false
}

// plainHost is a host that is safe to show to an agent and to a shell.
var plainHost = regexp.MustCompile(`^[a-z0-9.:_-]+$`)

func (c *Client) noteRefused(host string) {
	if !plainHost.MatchString(host) {
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if len(c.refused) < maxRefused && !slices.Contains(c.refused, host) {
		c.refused = append(c.refused, host)
	}
}

// forward passes a plain HTTP request on.
func (p *Proxy) forward(w http.ResponseWriter, r *http.Request, client *Client) {
	if r.URL.Scheme != "http" {
		http.Error(w, "Yishan's network proxy forwards only http; use CONNECT.", http.StatusBadRequest)
		return
	}
	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()
	defer context.AfterFunc(client.ctx, cancel)()
	proxy := httputil.ReverseProxy{
		Rewrite: func(out *httputil.ProxyRequest) {
			out.Out.URL = out.In.URL
			out.Out.Host = out.In.URL.Host // the domain that was checked, whatever the Host header says
		},
		Transport: p.upstream.transport,
		ErrorHandler: func(w http.ResponseWriter, _ *http.Request, err error) {
			http.Error(w, "Yishan's network proxy could not connect: "+err.Error(), http.StatusBadGateway)
		},
		FlushInterval: -1, // streams reach the client as they come
	}
	proxy.ServeHTTP(w, r.WithContext(ctx))
}

// tunnel connects the client to the host of a CONNECT request.
func (p *Proxy) tunnel(w http.ResponseWriter, r *http.Request, client *Client) {
	remote, err := p.upstream.dial(r.Context(), r.URL.Host, r.Header.Get(directHeader) != "")
	if err != nil {
		http.Error(w, "Yishan's network proxy could not connect: "+err.Error(), http.StatusBadGateway)
		return
	}
	defer remote.Close()
	hijacker, ok := w.(http.Hijacker)
	if !ok {
		http.Error(w, "this connection cannot be a tunnel", http.StatusInternalServerError)
		return
	}
	conn, buffered, err := hijacker.Hijack()
	if err != nil {
		log.Debug().Err(err).Msg("network proxy: take over a connection")
		return
	}
	defer conn.Close()
	if !client.hold(conn) || !client.hold(remote) {
		return
	}
	defer client.drop(conn)
	defer client.drop(remote)
	if _, err := fmt.Fprint(conn, "HTTP/1.1 200 Connection established\r\n\r\n"); err != nil {
		return // the client left
	}
	join(conn, buffered, remote)
}

// join copies both ways until both sides ended. in is what conn sends,
// with the bytes read already.
func join(conn net.Conn, in io.Reader, remote net.Conn) {
	var wg sync.WaitGroup
	wg.Go(func() { pipe(remote, in) })
	pipe(conn, remote)
	wg.Wait()
}

// pipe copies from to to, then tells to that nothing follows.
func pipe(to net.Conn, from io.Reader) {
	_, err := io.Copy(to, from)
	if half, ok := to.(interface{ CloseWrite() error }); ok && err == nil {
		_ = half.CloseWrite() // the other direction reports a broken connection
		return
	}
	_ = to.Close() // as above; this also ends the other direction
}
