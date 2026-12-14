package webfetch

import (
	"context"
	"errors"
	"fmt"
	"net"
	"net/url"
	"os"
	"strings"
	"syscall"
)

// ErrBlockedAddress is returned for a URL whose host is on this machine or on
// a private network.
var ErrBlockedAddress = errors.New("the address is on this machine or a private network")

// blockedNets are the non-public ranges the net package has no test for:
// "this network" and carrier-grade NAT, which VPNs such as Tailscale use.
var blockedNets = mustParseCIDRs("0.0.0.0/8", "100.64.0.0/10", "192.0.0.0/24")

func mustParseCIDRs(cidrs ...string) []*net.IPNet {
	nets := make([]*net.IPNet, 0, len(cidrs))
	for _, cidr := range cidrs {
		_, parsed, err := net.ParseCIDR(cidr)
		if err != nil {
			panic(err)
		}
		nets = append(nets, parsed)
	}
	return nets
}

// isPublic reports whether ip may be fetched.
func isPublic(ip net.IP) bool {
	if v4 := ip.To4(); v4 != nil {
		ip = v4
	}
	if ip.IsLoopback() || ip.IsPrivate() || ip.IsUnspecified() || ip.IsMulticast() ||
		ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() || ip.IsInterfaceLocalMulticast() {
		return false
	}
	for _, blocked := range blockedNets {
		if blocked.Contains(ip) {
			return false
		}
	}
	return true
}

// checkURL accepts an http or https URL whose host permit accepts, and
// resolves only to addresses allow accepts.
func (f *fetcher) checkURL(ctx context.Context, target *url.URL) error {
	if target.Scheme != "http" && target.Scheme != "https" {
		return fmt.Errorf("only http and https URLs can be fetched, not %q", target.Scheme)
	}
	host := target.Hostname()
	if host == "" {
		return errors.New("the URL has no host")
	}
	if f.permit != nil {
		if err := f.permit(ctx, host); err != nil {
			return err
		}
	}
	ips := []net.IP{net.ParseIP(host)}
	if ips[0] == nil {
		resolved, err := f.resolve(ctx, host)
		if err != nil {
			return fmt.Errorf("resolve %s: %w", host, err)
		}
		ips = resolved
	}
	for _, ip := range ips {
		if !f.allow(ip) {
			return fmt.Errorf("%s (%s): %w", host, ip, ErrBlockedAddress)
		}
	}
	return nil
}

// dial connects to a proxy as configured, and to anything else only when
// allow accepts the address actually dialed, so a host that resolves
// differently between the check and the dial is still refused.
func (f *fetcher) dial(ctx context.Context, network, address string) (net.Conn, error) {
	if f.proxies[address] {
		return (&net.Dialer{}).DialContext(ctx, network, address)
	}
	dialer := &net.Dialer{Control: func(_, address string, _ syscall.RawConn) error {
		host, _, err := net.SplitHostPort(address)
		if err != nil {
			return err
		}
		if ip := net.ParseIP(host); ip == nil || !f.allow(ip) {
			return fmt.Errorf("%s: %w", host, ErrBlockedAddress)
		}
		return nil
	}}
	return dialer.DialContext(ctx, network, address)
}

// proxyAddresses are the host:port of the proxies the environment sets; the
// user chose them, so they may be on this machine.
func proxyAddresses() map[string]bool {
	addresses := map[string]bool{}
	for _, key := range []string{"HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy", "ALL_PROXY", "all_proxy"} {
		value := strings.TrimSpace(os.Getenv(key))
		if value == "" {
			continue
		}
		if !strings.Contains(value, "://") {
			value = "http://" + value
		}
		parsed, err := url.Parse(value)
		if err != nil || parsed.Hostname() == "" {
			continue
		}
		port := parsed.Port()
		if port == "" {
			port = map[string]string{"https": "443", "socks5": "1080"}[parsed.Scheme]
		}
		if port == "" {
			port = "80"
		}
		addresses[net.JoinHostPort(parsed.Hostname(), port)] = true
	}
	return addresses
}
