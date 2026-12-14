package netproxy

import (
	"bufio"
	"cmp"
	"context"
	"crypto/tls"
	"encoding/base64"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"time"

	"golang.org/x/net/http/httpproxy"
	"golang.org/x/net/proxy"
)

const (
	dialTimeout = 30 * time.Second
	// maxIdleConns bounds the kept connections of plain HTTP requests.
	maxIdleConns    = 20
	idleConnTimeout = time.Minute
)

// upstream connects to the internet as the user does: through their own
// proxy, except for the hosts their NO_PROXY names.
type upstream struct {
	proxyFor  func(*url.URL) (*url.URL, error)
	transport *http.Transport
}

func newUpstream(env func(string) string) upstream {
	either := func(name, lower string) string { return cmp.Or(env(name), env(lower)) }
	all := either("ALL_PROXY", "all_proxy")
	proxyFor := (&httpproxy.Config{
		HTTPProxy:  cmp.Or(either("HTTP_PROXY", "http_proxy"), all),
		HTTPSProxy: cmp.Or(either("HTTPS_PROXY", "https_proxy"), all),
		NoProxy:    either("NO_PROXY", "no_proxy"),
	}).ProxyFunc()
	return upstream{proxyFor: proxyFor, transport: &http.Transport{
		Proxy:              func(r *http.Request) (*url.URL, error) { return proxyFor(r.URL) },
		DialContext:        (&net.Dialer{Timeout: dialTimeout}).DialContext,
		MaxIdleConns:       maxIdleConns,
		IdleConnTimeout:    idleConnTimeout,
		DisableCompression: true, // the client gets the answer as it was sent
	}}
}

// dial connects to address, a host and port, for a tunnel.
func (u upstream) dial(ctx context.Context, address string, direct bool) (net.Conn, error) {
	ctx, cancel := context.WithTimeout(ctx, dialTimeout)
	defer cancel()
	var dialer net.Dialer
	if direct {
		return dialer.DialContext(ctx, "tcp", address)
	}
	through, err := u.proxyFor(&url.URL{Scheme: "https", Host: address})
	if err != nil {
		return nil, fmt.Errorf("read the user's proxy settings: %w", err)
	}
	if through == nil {
		return dialer.DialContext(ctx, "tcp", address)
	}
	conn, err := dialThrough(ctx, through, address)
	if err != nil {
		return nil, fmt.Errorf("through the proxy %s: %w", through.Host, err)
	}
	return conn, nil
}

// dialThrough connects to address through another proxy.
func dialThrough(ctx context.Context, through *url.URL, address string) (net.Conn, error) {
	if through.Scheme == "socks5" || through.Scheme == "socks5h" {
		dialer, err := proxy.FromURL(through, &net.Dialer{})
		if err != nil {
			return nil, err
		}
		return dialer.(proxy.ContextDialer).DialContext(ctx, "tcp", address)
	}
	port := through.Port()
	if port == "" {
		port = map[string]string{"http": "80", "https": "443"}[through.Scheme]
	}
	conn, err := (&net.Dialer{}).DialContext(ctx, "tcp", net.JoinHostPort(through.Hostname(), port))
	if err != nil {
		return nil, err
	}
	if through.Scheme == "https" {
		conn = tls.Client(conn, &tls.Config{ServerName: through.Hostname()})
	}
	header := http.Header{}
	if user := through.User; user != nil {
		header.Set("Proxy-Authorization", basicAuth(user))
	}
	tunnel, err := connect(ctx, conn, address, header)
	if err != nil {
		conn.Close()
		return nil, err
	}
	return tunnel, nil
}

func basicAuth(user *url.Userinfo) string {
	password, _ := user.Password()
	return "Basic " + base64.StdEncoding.EncodeToString([]byte(user.Username()+":"+password))
}

// connect asks the proxy at the other end of conn for a tunnel to address.
func connect(ctx context.Context, conn net.Conn, address string, header http.Header) (net.Conn, error) {
	// A proxy that does not answer is given up with the context.
	stop := context.AfterFunc(ctx, func() { _ = conn.Close() })
	defer stop()
	request := &http.Request{
		Method: http.MethodConnect, URL: &url.URL{Opaque: address}, Host: address, Header: header,
	}
	if err := request.Write(conn); err != nil {
		return nil, fmt.Errorf("ask for a tunnel: %w", err)
	}
	reader := bufio.NewReader(conn)
	response, err := http.ReadResponse(reader, request)
	if err != nil {
		return nil, fmt.Errorf("read the proxy's answer: %w", err)
	}
	if response.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("the proxy answered %s", response.Status)
	}
	return bufferedConn{Conn: conn, reader: reader}, nil
}

// bufferedConn is a connection some of whose input was read already.
type bufferedConn struct {
	net.Conn
	reader *bufio.Reader
}

func (c bufferedConn) Read(p []byte) (int, error) { return c.reader.Read(p) }

// CloseWrite tells the other side that nothing follows, where the connection
// can.
func (c bufferedConn) CloseWrite() error {
	if half, ok := c.Conn.(interface{ CloseWrite() error }); ok {
		return half.CloseWrite()
	}
	return c.Close()
}
