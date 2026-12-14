package webfetch

import (
	"context"
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"github.com/MichaelKinsy/PiG/ai"
	"golang.org/x/text/encoding/simplifiedchinese"

	"yishan/apps/cli/internal/nativeagent/toolschema"
)

func TestSchemaMatchesTheTool(t *testing.T) {
	if err := toolschema.Check(schemas, []string{ToolName}); err != nil {
		t.Fatal(err)
	}
}

func TestIsPublic(t *testing.T) {
	for address, want := range map[string]bool{
		"127.0.0.1": false, "10.1.2.3": false, "172.16.0.1": false, "192.168.1.1": false,
		"169.254.169.254": false, "0.0.0.0": false, "100.100.1.1": false, "::1": false,
		"fc00::1": false, "fe80::1": false, "::ffff:127.0.0.1": false, "224.0.0.1": false,
		"8.8.8.8": true, "198.18.0.1": true, "2606:4700::1111": true,
	} {
		if got := isPublic(net.ParseIP(address)); got != want {
			t.Errorf("isPublic(%s) = %v, want %v", address, got, want)
		}
	}
}

// testFetcher reaches the test server on loopback and resolves the hosts of
// hosts; every other address follows the real rule.
func testFetcher(hosts map[string]string) *fetcher {
	f := newFetcher(func(ip net.IP) bool { return ip.IsLoopback() || isPublic(ip) })
	f.resolve = func(_ context.Context, host string) ([]net.IP, error) {
		if address, ok := hosts[host]; ok {
			return []net.IP{net.ParseIP(address)}, nil
		}
		return nil, errors.New("unknown host")
	}
	return f
}

func TestCheckURLRefusesOtherSchemesAndPrivateHosts(t *testing.T) {
	f := newFetcher(isPublic)
	f.resolve = func(context.Context, string) ([]net.IP, error) { return []net.IP{net.ParseIP("127.0.0.1")}, nil }
	for raw, want := range map[string]error{
		"http://localhost:8080/": ErrBlockedAddress,
		"http://10.0.0.1/admin":  ErrBlockedAddress,
		"http://[::1]/":          ErrBlockedAddress,
	} {
		target, _ := url.Parse(raw)
		if err := f.checkURL(t.Context(), target); !errors.Is(err, want) {
			t.Errorf("checkURL(%s) = %v", raw, err)
		}
	}
	target, _ := url.Parse("file:///etc/passwd")
	if err := f.checkURL(t.Context(), target); err == nil || !strings.Contains(err.Error(), "http and https") {
		t.Errorf("file URL: %v", err)
	}
}

func TestDialRefusesPrivateAddressesButNotTheConfiguredProxy(t *testing.T) {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = listener.Close() })
	f := newFetcher(isPublic)
	if _, err := f.dial(t.Context(), "tcp", listener.Addr().String()); !errors.Is(err, ErrBlockedAddress) {
		t.Fatalf("dial loopback = %v", err)
	}
	f.proxies = map[string]bool{listener.Addr().String(): true}
	conn, err := f.dial(t.Context(), "tcp", listener.Addr().String())
	if err != nil {
		t.Fatalf("dial the proxy: %v", err)
	}
	_ = conn.Close()
}

func newSite(t *testing.T) *httptest.Server {
	t.Helper()
	const gbkPage = `<html><head><meta charset="gbk"></head><body><p>你好</p></body></html>`
	gbk, _ := simplifiedchinese.GBK.NewEncoder().String(gbkPage)
	mux := http.NewServeMux()
	mux.HandleFunc("/page", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = w.Write([]byte(`<html><head><script>steal()</script></head><body><h1>Title</h1>` +
			`<p>Read <a href="/docs">the docs</a>.</p></body></html>`))
	})
	mux.HandleFunc("/gbk", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html")
		_, _ = w.Write([]byte(gbk))
	})
	mux.HandleFunc("/plain", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/plain")
		_, _ = w.Write([]byte("just text"))
	})
	mux.HandleFunc("/image", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "image/png")
		_, _ = w.Write([]byte{0x89, 'P', 'N', 'G'})
	})
	mux.HandleFunc("/to-internal", func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, "http://internal.test/secret", http.StatusFound)
	})
	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)
	return server
}

func run(t *testing.T, f *fetcher, args map[string]any) (string, map[string]any, error) {
	t.Helper()
	raw, _ := json.Marshal(args)
	result, err := execute(t.Context(), f, raw)
	if err != nil {
		return "", nil, err
	}
	details, _ := result.Details.(map[string]any)
	return result.Content[0].(ai.TextContent).Text, details, nil
}

func TestFetchReadsPagesAsMarkdownOrText(t *testing.T) {
	site := newSite(t)
	f := testFetcher(map[string]string{"internal.test": "10.0.0.1"})
	text, details, err := run(t, f, map[string]any{"url": site.URL + "/page"})
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(text, "# Title") || !strings.Contains(text, "[the docs]("+site.URL+"/docs)") ||
		strings.Contains(text, "steal") {
		t.Fatalf("markdown = %q", text)
	}
	if pages := details["pages"].([]page); pages[0].Status != http.StatusOK {
		t.Fatalf("details = %+v", details)
	}
	if text, _, err := run(t, f, map[string]any{"url": site.URL + "/gbk"}); err != nil || text != "你好" {
		t.Fatalf("gbk page = %q, %v", text, err)
	}
	if text, _, err := run(t, f, map[string]any{"url": site.URL + "/plain"}); err != nil || text != "just text" {
		t.Fatalf("plain page = %q, %v", text, err)
	}
}

func TestFetchFailsForImagesErrorsAndPrivateRedirects(t *testing.T) {
	site := newSite(t)
	f := testFetcher(map[string]string{"internal.test": "10.0.0.1"})
	for path, want := range map[string]string{
		"/image":       ErrUnsupportedContent.Error(),
		"/missing":     "HTTP 404",
		"/to-internal": ErrBlockedAddress.Error(),
	} {
		if _, _, err := run(t, f, map[string]any{"url": site.URL + path}); err == nil ||
			!strings.Contains(err.Error(), want) {
			t.Errorf("%s: %v, want %q", path, err, want)
		}
	}
}

func TestBatchKeepsThePagesThatCouldBeRead(t *testing.T) {
	site := newSite(t)
	f := testFetcher(nil)
	pages := []map[string]string{{"url": site.URL + "/plain"}, {"url": site.URL + "/missing"}}
	text, details, err := run(t, f, map[string]any{"pages": pages})
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(text, "## "+site.URL+"/plain\n\njust text") || !strings.Contains(text, "Error: HTTP 404") {
		t.Fatalf("text = %q", text)
	}
	if reports := details["pages"].([]page); len(reports) != 2 || reports[1].Error == "" {
		t.Fatalf("details = %+v", details)
	}
	allMissing := []map[string]string{{"url": site.URL + "/missing"}, {"url": site.URL + "/gone"}}
	if _, _, err := run(t, f, map[string]any{"pages": allMissing}); err == nil {
		t.Fatal("a batch that read nothing succeeded")
	}
}

func TestInputNeedsOneOfURLAndPages(t *testing.T) {
	f := testFetcher(nil)
	for _, args := range []map[string]any{
		{},
		{"url": "https://example.com", "pages": []map[string]string{{"url": "https://example.com"}}},
		{"pages": []map[string]string{{"url": " "}}},
		{"pages": make([]map[string]string, maxPages+1)},
	} {
		if _, _, err := run(t, f, args); err == nil {
			t.Errorf("%v was accepted", args)
		}
	}
}

func TestFitPageCutsOnACharacterBoundary(t *testing.T) {
	report := page{}
	got := fitPage(strings.Repeat("你", 10), 7, &report)
	if !strings.HasPrefix(got, "你你\n\n[Truncated") || !report.Truncated {
		t.Fatalf("fitPage = %q, %+v", got, report)
	}
}

func TestFetchAsksForEachHostOfARedirect(t *testing.T) {
	site := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, "http://refused.test/", http.StatusFound)
	}))
	defer site.Close()
	f := testFetcher(nil)
	refusal := errors.New("the user does not allow it")
	var asked []string
	f.permit = func(_ context.Context, host string) error {
		asked = append(asked, host)
		if host == "refused.test" {
			return refusal
		}
		return nil
	}
	if _, _, err := f.fetch(t.Context(), site.URL); !errors.Is(err, refusal) {
		t.Errorf("err = %v, want the refusal", err)
	}
	if len(asked) != 2 || asked[0] != "127.0.0.1" {
		t.Errorf("asked %v, want the page's host and the one it redirects to", asked)
	}
}
