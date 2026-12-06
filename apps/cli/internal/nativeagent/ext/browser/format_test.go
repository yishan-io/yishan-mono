package browser

import (
	"strings"
	"testing"
)

func TestFormatList(t *testing.T) {
	got := formatList(listResult{Tabs: []tab{
		{TabID: "t1", URL: "http://localhost:3000/", Title: "App", Shown: true},
		{TabID: "t2"},
	}})
	want := "Browser tabs of this workspace, the one shown last first:\n" +
		"- t1: \"App\" http://localhost:3000/ (on screen)\n- t2: blank page"
	if got != want {
		t.Fatalf("got:\n%s", got)
	}
	if empty := formatList(listResult{}); !strings.Contains(empty, "browser_open") {
		t.Fatalf("empty = %q", empty)
	}
}

func TestFormatLoad(t *testing.T) {
	clean := formatLoad("Opened", loadResult{tab: tab{TabID: "t1", URL: "http://a/", Title: "A"}})
	if clean != "Opened \"A\" http://a/ in tab t1.\nSo far: 0 console errors, 0 failed requests." {
		t.Fatalf("clean:\n%s", clean)
	}
	failed := formatLoad("Reloaded", loadResult{
		tab: tab{TabID: "t1", URL: "http://a/"}, Loading: true, LoadError: "ERR_CONNECTION_REFUSED: http://a/",
		ConsoleErrors: 2,
	})
	for _, part := range []string{"failed to load: ERR_CONNECTION_REFUSED", "still loading", "2 console errors",
		"browser_console"} {
		if !strings.Contains(failed, part) {
			t.Fatalf("missing %q in:\n%s", part, failed)
		}
	}
}

func TestFormatConsole(t *testing.T) {
	got := formatConsole(consoleResult{
		TabID: "t1", Omitted: 3, Load: pageLoad{Index: 2, URL: "http://a/"},
		Entries: []consoleEntry{
			{Level: "error", Source: "exception", Text: "TypeError: x", URL: "http://a/app.js", Line: 3, Column: 7,
				Stack: "at f (app.js:3:7)\nat g (app.js:9:1)"},
			{Level: "info", Source: "console", Text: "ready"},
		},
	})
	want := untrustedNote + "\n" +
		"Console of tab t1, page load 2 (http://a/): 2 entries; 3 older ones left out (raise limit to see them).\n" +
		"[error exception] TypeError: x (http://a/app.js:3:7)\n    at f (app.js:3:7)\n    at g (app.js:9:1)\n" +
		"[info] ready"
	if got != want {
		t.Fatalf("got:\n%s", got)
	}
}

func TestFormatNetwork(t *testing.T) {
	ms := 120
	got := formatNetwork(networkResult{TabID: "t1", Load: pageLoad{Index: 1, URL: "http://a/"}, Requests: []request{
		{ID: "r1", Method: "GET", URL: "http://a/api", ResourceType: "Fetch", Status: 500, StatusText: "Server Error",
			DurationMs: &ms},
		{ID: "r2", Method: "POST", URL: "http://a/x", Failure: "net::ERR_FAILED"},
		{ID: "r3", Method: "GET", URL: "http://a/slow"},
	}}, true)
	want := "Requests of tab t1, page load 1 (http://a/): 3 shown.\n" +
		"r1 GET http://a/api → 500 Server Error (Fetch, 120ms)\n" +
		"r2 POST http://a/x → failed: net::ERR_FAILED\n" +
		"r3 GET http://a/slow → pending\n" +
		"Read a response body with browser_network and its requestId."
	if got != want {
		t.Fatalf("got:\n%s", got)
	}
	empty := networkResult{TabID: "t1", Load: pageLoad{Index: 1, URL: "http://a/"}}
	if hint := formatNetwork(empty, true); !strings.Contains(hint, "Pass failedOnly false") {
		t.Fatalf("no hint:\n%s", hint)
	}
	if plain := formatNetwork(empty, false); strings.Contains(plain, "failedOnly") {
		t.Fatalf("hint without the filter:\n%s", plain)
	}
}

func TestFormatBodyAndSnapshot(t *testing.T) {
	body := formatBody("r1", bodyResult{Body: `{"ok":false}`, Truncated: true})
	wantBody := "<page-content>\n{\"ok\":false}\n</page-content>"
	if !strings.Contains(body, "cut short") || !strings.Contains(body, wantBody) {
		t.Fatalf("body:\n%s", body)
	}
	if binary := formatBody("r1", bodyResult{Body: "AAAA", Base64Encoded: true}); strings.Contains(binary, "AAAA") {
		t.Fatalf("binary body shown: %s", binary)
	}
	snapshot := formatSnapshot(snapshotResult{TabID: "t1", URL: "http://a/", Title: "A", Text: "- main",
		Truncated: true})
	if !strings.HasPrefix(snapshot, untrustedNote) || !strings.Contains(snapshot, "pass a selector") ||
		!strings.HasSuffix(snapshot, "<page-content>\n- main\n</page-content>") {
		t.Fatalf("snapshot:\n%s", snapshot)
	}
}

func TestFormatEvaluate(t *testing.T) {
	got := formatEvaluate(evaluateResult{TabID: "t1", Value: `{"a":1}`, Type: "object", Truncated: true})
	want := untrustedNote + "\nThe script's value in tab t1 (object) (cut short; pass a larger maxLength for more):" +
		"\n<page-content>\n{\"a\":1}\n</page-content>"
	if got != want {
		t.Fatalf("got:\n%s", got)
	}
}

func TestFormatAction(t *testing.T) {
	got := formatLoad("Clicked element 12; now at", loadResult{tab: tab{TabID: "t1", URL: "http://localhost/b"}})
	if got != "Clicked element 12; now at http://localhost/b in tab t1.\nSo far: 0 console errors, 0 failed requests." {
		t.Fatalf("got:\n%s", got)
	}
}
