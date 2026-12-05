package lsp

import (
	"bufio"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
)

// TestMain lets the test binary act as a language server: with FAKE_LSP set it
// speaks LSP on stdio, behaving by the scenario in its first argument (the
// counterpart of pi-lsp's mock-lsp-server.mjs).
func TestMain(m *testing.M) {
	if os.Getenv("FAKE_LSP") == "1" {
		(&fakeServer{scenario: os.Args[1], out: os.Stdout}).serve(os.Stdin)
		return
	}
	os.Exit(m.Run())
}

type fakeServer struct {
	scenario string
	out      io.Writer
	mu       sync.Mutex
	opened   []string
}

func (f *fakeServer) send(message map[string]any) {
	message["jsonrpc"] = "2.0"
	body, _ := json.Marshal(message)
	f.mu.Lock()
	defer f.mu.Unlock()
	fmt.Fprintf(f.out, "Content-Length: %d\r\n\r\n%s", len(body), body)
}

func (f *fakeServer) serve(in io.Reader) {
	reader := bufio.NewReader(in)
	for {
		length := 0
		for {
			line, err := reader.ReadString('\n')
			if err != nil {
				return
			}
			if line = strings.TrimSpace(line); line == "" {
				break
			}
			if value, ok := strings.CutPrefix(line, "Content-Length:"); ok {
				length, _ = strconv.Atoi(strings.TrimSpace(value))
			}
		}
		body := make([]byte, length)
		if _, err := io.ReadFull(reader, body); err != nil {
			return
		}
		var message struct {
			ID     json.RawMessage `json:"id"`
			Method string          `json:"method"`
			Params map[string]any  `json:"params"`
		}
		_ = json.Unmarshal(body, &message)
		if message.Method == "exit" {
			return
		}
		f.handle(message.ID, message.Method, message.Params)
	}
}

func fakeDiagnostic(message string, line int) map[string]any {
	return map[string]any{
		"range": map[string]any{
			"start": map[string]any{"line": line, "character": 0},
			"end":   map[string]any{"line": line, "character": 1},
		},
		"severity": 1,
		"source":   "fixture",
		"message":  message,
		"data":     "kept",
	}
}

func (f *fakeServer) publish(uri string, diagnostics ...map[string]any) {
	if diagnostics == nil {
		diagnostics = []map[string]any{}
	}
	f.send(map[string]any{
		"method": "textDocument/publishDiagnostics", "params": map[string]any{"uri": uri, "diagnostics": diagnostics},
	})
}

func (f *fakeServer) capabilities() map[string]any {
	switch f.scenario {
	case "pull", "pull-empty-then-push":
		return map[string]any{"diagnosticProvider": map[string]any{}}
	case "fix":
		return map[string]any{"codeActionProvider": map[string]any{"resolveProvider": true}}
	}
	return map[string]any{}
}

func (f *fakeServer) handle(id json.RawMessage, method string, params map[string]any) {
	if f.scenario == "hang" {
		return // a server that never answers
	}
	switch method {
	case "initialize":
		f.send(map[string]any{"id": id, "result": map[string]any{"capabilities": f.capabilities()}})
	case "textDocument/didOpen":
		f.didOpen(params["textDocument"].(map[string]any)["uri"].(string))
	case "textDocument/diagnostic":
		items := []map[string]any{fakeDiagnostic("pull diagnostic", 0)}
		if f.scenario == "pull-empty-then-push" {
			items = []map[string]any{}
		}
		f.send(map[string]any{"id": id, "result": map[string]any{"kind": "full", "items": items}})
	case "textDocument/codeAction":
		f.send(map[string]any{"id": id, "result": []any{
			map[string]any{"title": "Fix all", "kind": "source.fixAll.fake", "data": "token"},
			map[string]any{"title": "Other", "kind": "quickfix"},
		}})
	case "codeAction/resolve":
		f.resolve(id, params)
	case "shutdown":
		f.send(map[string]any{"id": id, "result": nil})
	}
}

func (f *fakeServer) didOpen(uri string) {
	f.mu.Lock()
	f.opened = append(f.opened, uri)
	opened := len(f.opened)
	f.mu.Unlock()
	switch f.scenario {
	case "push-silent":
		return
	case "push-silent-then-diagnostic":
		time.AfterFunc(40*time.Millisecond, func() { f.publish(uri, fakeDiagnostic("late push-only diagnostic", 0)) })
		return
	case "pull":
		return
	}
	f.publish(uri)
	switch f.scenario {
	case "push-sequence":
		time.AfterFunc(20*time.Millisecond, func() { f.publish(uri, fakeDiagnostic("first", 0)) })
		time.AfterFunc(40*time.Millisecond, func() {
			f.publish(uri, fakeDiagnostic("first", 0), fakeDiagnostic("second", 1))
		})
	case "pull-empty-then-push":
		time.AfterFunc(
			40*time.Millisecond,
			func() { f.publish(uri, fakeDiagnostic("late pull-capable diagnostic", 0)) },
		)
	case "batch-push":
		if opened == 3 {
			time.AfterFunc(5*time.Millisecond, func() {
				f.mu.Lock()
				all := append([]string{}, f.opened...)
				f.mu.Unlock()
				for _, u := range all {
					f.publish(u, fakeDiagnostic("ready:"+u, 0))
				}
			})
		}
	}
}

// resolve answers codeAction/resolve with an edit that upper-cases "one" on
// line 0 of the opened document.
func (f *fakeServer) resolve(id json.RawMessage, params map[string]any) {
	f.mu.Lock()
	uri := f.opened[0]
	f.mu.Unlock()
	edit := map[string]any{"range": map[string]any{
		"start": map[string]any{"line": 0, "character": 0}, "end": map[string]any{"line": 0, "character": 3},
	}, "newText": "ONE"}
	params["title"] = params["title"].(string) + ":resolved"
	params["edit"] = map[string]any{"changes": map[string]any{uri: []any{edit}}}
	f.send(map[string]any{"id": id, "result": params})
}
