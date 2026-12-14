package netproxy

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
)

const (
	// URLVariable holds the proxy's address for the programs of Yishan that
	// a client starts; unlike HTTPS_PROXY, nothing else changes it.
	URLVariable = "YISHAN_NETWORK_PROXY"
	// ConnectCommandName is the hidden yishan command that runs Connect as
	// SSH's ProxyCommand.
	ConnectCommandName = "network-proxy-connect"
)

// Connect joins in and out with a connection to host and port through the
// proxy at proxyURL. It ends when the other side does.
func Connect(ctx context.Context, proxyURL, host, port string, in io.Reader, out io.Writer) error {
	target, err := url.Parse(proxyURL)
	if err != nil || target.Host == "" || target.User == nil {
		return errors.New(URLVariable + " does not hold the address of Yishan's network proxy")
	}
	conn, err := (&net.Dialer{}).DialContext(ctx, "tcp", target.Host)
	if err != nil {
		return fmt.Errorf("connect to Yishan's network proxy: %w", err)
	}
	defer conn.Close()
	header := http.Header{"Proxy-Authorization": {basicAuth(target.User)}, directHeader: {"1"}}
	tunnel, err := connect(ctx, conn, net.JoinHostPort(host, port), header)
	if err != nil {
		return fmt.Errorf("connect to %s: %w", host, err)
	}
	go pipe(tunnel, in) // ends with the process; in may never end
	_, err = io.Copy(out, tunnel)
	return err
}
