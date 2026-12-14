package netproxy

import (
	"bytes"
	"context"
	"errors"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os/exec"
	"strings"
	"sync"
	"testing"
	"time"
)

// fixture is a proxy, one client and a site they can reach. The client may
// reach the domains in allowed; names resolve only through a user's proxy.
type fixture struct {
	proxy  *Proxy
	client *Client
	site   *httptest.Server

	mu      sync.Mutex
	allowed map[string]bool
}

func noEnv(string) string { return "" }

func newFixture(t *testing.T, env func(string) string, allowed ...string) *fixture {
	t.Helper()
	f := &fixture{proxy: New(env), allowed: map[string]bool{}}
	for _, host := range allowed {
		f.allow(host)
	}
	f.site = httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.WriteString(w, "hello from "+r.Host)
	}))
	t.Cleanup(f.site.Close)
	t.Cleanup(f.proxy.Close)
	client, err := f.proxy.Open(f.check)
	if err != nil {
		t.Fatal(err)
	}
	f.client = client
	return f
}

func (f *fixture) allow(host string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.allowed[host] = true
}

func (f *fixture) check(_ context.Context, host string) (bool, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if host == "broken.test" {
		return true, errors.New("the settings cannot be read")
	}
	return f.allowed[host], nil
}

// through is a client of the site that uses the proxy at proxyURL.
func (f *fixture) through(t *testing.T, proxyURL string) *http.Client {
	t.Helper()
	parsed, err := url.Parse(proxyURL)
	if err != nil {
		t.Fatal(err)
	}
	transport := f.site.Client().Transport.(*http.Transport).Clone()
	transport.Proxy = http.ProxyURL(parsed)
	transport.TLSClientConfig.InsecureSkipVerify = true // the site has many names here
	t.Cleanup(transport.CloseIdleConnections)
	return &http.Client{Transport: transport, Timeout: 10 * time.Second}
}

func get(client *http.Client, target string) (int, string, error) {
	response, err := client.Get(target)
	if err != nil {
		return 0, "", err
	}
	defer response.Body.Close()
	body, err := io.ReadAll(response.Body)
	return response.StatusCode, string(body), err
}

func TestProxy_AllowsAndRefusesByDomain(t *testing.T) {
	f := newFixture(t, noEnv)
	plain := httptest.NewServer(f.site.Config.Handler)
	defer plain.Close()
	client := f.through(t, f.client.URL())
	for range 2 {
		if _, _, err := get(client, f.site.URL); err == nil || !strings.Contains(err.Error(), "Forbidden") {
			t.Fatalf("HTTPS: err = %v, want it refused", err)
		}
	}
	if status, body, err := get(client, plain.URL); err != nil || status != 403 ||
		!strings.Contains(body, "Yishan blocked") {
		t.Fatalf("HTTP: %d %q %v, want it refused with the reason", status, body, err)
	}
	if got := f.client.TakeRefused(); len(got) != 1 || got[0] != "127.0.0.1" {
		t.Errorf("refused %v, want the host once", got)
	}
	f.allow("127.0.0.1") // applies to the next request
	for _, target := range []string{f.site.URL, plain.URL} {
		if status, body, err := get(client, target); err != nil || status != 200 || !strings.Contains(body, "hello") {
			t.Errorf("%s: %d %q %v, want the page", target, status, body, err)
		}
	}
	if got := f.client.TakeRefused(); got != nil {
		t.Errorf("refused %v, want nothing new", got)
	}
}

func TestProxy_RefusesWhenTheCheckFails(t *testing.T) {
	f := newFixture(t, noEnv)
	status, body, err := get(f.through(t, f.client.URL()), "http://broken.test")
	if err != nil || status != 403 || !strings.Contains(body, "cannot be read") {
		t.Fatalf("%d %q %v, want it refused", status, body, err)
	}
}

func TestProxy_NeedsCredentials(t *testing.T) {
	f := newFixture(t, noEnv, "127.0.0.1")
	other, err := f.proxy.Open(f.check)
	if err != nil {
		t.Fatal(err)
	}
	mine, _ := url.Parse(f.client.URL())
	theirs, _ := url.Parse(other.URL())
	token, _ := theirs.User.Password()
	cases := map[string]string{
		"none":                   "http://" + mine.Host,
		"unknown user":           "http://nobody:x@" + mine.Host,
		"wrong password":         "http://" + mine.User.Username() + ":x@" + mine.Host,
		"another one's password": "http://" + mine.User.Username() + ":" + token + "@" + mine.Host,
	}
	for name, proxyURL := range cases {
		if _, _, err := get(f.through(t, proxyURL), f.site.URL); err == nil ||
			!strings.Contains(err.Error(), "Proxy Authentication Required") {
			t.Errorf("%s: err = %v, want it refused", name, err)
		}
	}
	if status, _, err := get(http.DefaultClient, "http://"+mine.Host+RefusedPath); err != nil || status != 401 {
		t.Errorf("refused domains without credentials: %d, %v", status, err)
	}
	f.client.Close()
	if _, _, err := get(f.through(t, f.client.URL()), f.site.URL); err == nil {
		t.Error("the proxy serves a client that ended")
	}
	if _, _, err := get(f.through(t, other.URL()), f.site.URL); err != nil {
		t.Errorf("another client ended too: %v", err)
	}
}

// Git asks without credentials first, as curl does with --proxy-anyauth, and
// must be able to ask again.
func TestProxy_TellsWhichCredentialsItNeeds(t *testing.T) {
	curl, err := exec.LookPath("curl")
	if err != nil {
		t.Skip("needs curl")
	}
	f := newFixture(t, noEnv, "127.0.0.1")
	cmd := exec.Command(curl, "-sSk", "--noproxy", "", "--proxy-anyauth", "-x", f.client.URL(), f.site.URL)
	if out, err := cmd.CombinedOutput(); err != nil || !strings.HasPrefix(string(out), "hello") {
		t.Fatalf("%v: %s", err, out)
	}
}

func TestProxy_RefusedPathListsDomainsOnce(t *testing.T) {
	f := newFixture(t, noEnv)
	client := f.through(t, f.client.URL())
	_, _, _ = get(client, "http://one.test")
	_, _, _ = get(client, "http://TWO.test:81")
	for _, want := range []string{"one.test\ntwo.test", ""} {
		if status, body, err := get(http.DefaultClient, f.client.URL()+RefusedPath); err != nil || status != 200 ||
			body != want {
			t.Errorf("%d %q %v, want %q", status, body, err, want)
		}
	}
}

func TestProxy_ClosingEndsTunnels(t *testing.T) {
	ends := map[string]func(*fixture){
		"client": func(f *fixture) { f.client.Close() }, "proxy": func(f *fixture) { f.proxy.Close() },
	}
	for name, end := range ends {
		t.Run(name, func(t *testing.T) {
			f := newFixture(t, noEnv, "127.0.0.1")
			silent, err := net.Listen("tcp", "127.0.0.1:0")
			if err != nil {
				t.Fatal(err)
			}
			defer silent.Close()
			in, _ := io.Pipe() // SSH that says nothing
			host, port, _ := net.SplitHostPort(silent.Addr().String())
			done := make(chan error, 1)
			go func() { done <- Connect(context.Background(), f.client.URL(), host, port, in, io.Discard) }()
			remote, err := silent.Accept()
			if err != nil {
				t.Fatal(err)
			}
			defer remote.Close()
			waitForTunnel(t, f.client)
			end(f)
			select {
			case <-done:
			case <-time.After(5 * time.Second):
				t.Fatal("the tunnel outlived it")
			}
			if _, err := f.proxy.Open(f.check); (err == nil) != (name == "client") {
				t.Errorf("open a client afterwards: %v", err)
			}
		})
	}
}

func waitForTunnel(t *testing.T, client *Client) {
	t.Helper()
	for range 500 {
		client.mu.Lock()
		held := len(client.conns)
		client.mu.Unlock()
		if held == 2 {
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatal("no tunnel")
}

func TestConnect(t *testing.T) {
	f := newFixture(t, noEnv, "127.0.0.1")
	echo, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer echo.Close()
	go func() {
		conn, err := echo.Accept()
		if err != nil {
			return
		}
		defer conn.Close()
		_, _ = io.Copy(conn, conn)
	}()
	host, port, _ := net.SplitHostPort(echo.Addr().String())
	var out bytes.Buffer
	if err := Connect(t.Context(), f.client.URL(), host, port, strings.NewReader("SSH-2.0"), &out); err != nil ||
		out.String() != "SSH-2.0" {
		t.Fatalf("got %q, %v, want what was sent", out.String(), err)
	}
	err = Connect(t.Context(), f.client.URL(), "github.com", "22", strings.NewReader(""), &out)
	if err == nil || !strings.Contains(err.Error(), "github.com") || !strings.Contains(err.Error(), "403") {
		t.Errorf("err = %v, want the refused domain", err)
	}
	if err := Connect(t.Context(), "", host, port, strings.NewReader(""), &out); err == nil {
		t.Error("want an error without the proxy's address")
	}
}
