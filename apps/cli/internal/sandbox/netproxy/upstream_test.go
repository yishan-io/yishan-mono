package netproxy

import (
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
)

// userProxy is the user's own proxy: it sends every request to the site, so
// names that resolve nowhere work through it.
type userProxy struct {
	*httptest.Server
	asked chan string
}

func newUserProxy(t *testing.T, site *string) userProxy {
	t.Helper()
	p := userProxy{asked: make(chan string, 10)}
	p.Server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p.asked <- r.Method + " " + r.URL.Host + " " + r.Header.Get("Proxy-Authorization")
		if r.Method != http.MethodConnect {
			_, _ = io.WriteString(w, "plain from the user's proxy")
			return
		}
		remote, err := net.Dial("tcp", strings.TrimPrefix(*site, "https://"))
		if err != nil {
			w.WriteHeader(http.StatusBadGateway)
			return
		}
		conn, buffered, _ := w.(http.Hijacker).Hijack()
		_, _ = io.WriteString(conn, "HTTP/1.1 200 OK\r\n\r\n")
		join(conn, buffered, remote)
	}))
	t.Cleanup(p.Close)
	return p
}

func TestUpstream_PassesRequestsToTheUsersProxy(t *testing.T) {
	const credentials = "Basic bWU6c2VjcmV0" // me:secret
	for _, variable := range []string{"HTTPS_PROXY", "https_proxy", "ALL_PROXY"} {
		t.Run(variable, func(t *testing.T) {
			var site string
			own := newUserProxy(t, &site)
			withUser := strings.Replace(own.URL, "http://", "http://me:secret@", 1)
			f := newFixture(t, func(key string) string {
				return map[string]string{variable: withUser, "HTTP_PROXY": withUser, "NO_PROXY": "127.0.0.1"}[key]
			}, "example.test", "127.0.0.1")
			site = f.site.URL
			client := f.through(t, f.client.URL())
			if _, body, err := get(client, "https://example.test"); err != nil || body != "hello from example.test" {
				t.Fatalf("HTTPS: %q, %v", body, err)
			}
			if got := <-own.asked; got != "CONNECT example.test:443 "+credentials {
				t.Errorf("the user's proxy was asked %q", got)
			}
			if _, body, err := get(client, "http://example.test"); err != nil || !strings.HasPrefix(body, "plain") {
				t.Fatalf("HTTP: %q, %v", body, err)
			}
			if got := <-own.asked; got != "GET example.test "+credentials {
				t.Errorf("the user's proxy was asked %q", got)
			}
			if _, body, err := get(client, f.site.URL); err != nil || !strings.HasPrefix(body, "hello") {
				t.Fatalf("a host of NO_PROXY: %q, %v", body, err)
			}
			// A refused domain never gets to the user's proxy, and SSH does not use it.
			_, _, _ = get(client, "https://refused.test")
			host, port, _ := net.SplitHostPort(strings.TrimPrefix(f.site.URL, "https://"))
			_ = Connect(t.Context(), f.client.URL(), host, port, strings.NewReader(""), io.Discard)
			if len(own.asked) != 0 {
				t.Errorf("the user's proxy was asked %q", <-own.asked)
			}
		})
	}
}

func TestUpstream_ReportsTheUsersProxy(t *testing.T) {
	refusing := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusProxyAuthRequired)
	}))
	defer refusing.Close()
	u := newUpstream(func(key string) string { return map[string]string{"HTTPS_PROXY": refusing.URL}[key] })
	_, err := u.dial(t.Context(), "example.test:443", false)
	if err == nil || !strings.Contains(err.Error(), "407") ||
		!strings.Contains(err.Error(), refusing.Listener.Addr().String()) {
		t.Fatalf("err = %v, want the proxy and its answer", err)
	}
}

func TestUpstream_ReadsSocksProxies(t *testing.T) {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()
	first := make(chan byte, 1)
	go func() {
		conn, err := listener.Accept()
		if err != nil {
			return
		}
		defer conn.Close()
		hello := make([]byte, 1)
		_, _ = conn.Read(hello)
		first <- hello[0]
	}()
	u := newUpstream(func(key string) string {
		return map[string]string{"ALL_PROXY": "socks5h://" + listener.Addr().String()}[key]
	})
	if through, err := u.proxyFor(&url.URL{Scheme: "https", Host: "example.test:443"}); err != nil || through == nil {
		t.Fatalf("proxy = %v, %v", through, err)
	}
	if _, err := u.dial(t.Context(), "example.test:443", false); err == nil {
		t.Fatal("the fake proxy answers nothing, want an error")
	}
	if version := <-first; version != 5 {
		t.Errorf("the proxy read version %d, want SOCKS 5", version)
	}
}
