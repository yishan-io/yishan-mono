package browser

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"

	"github.com/MichaelKinsy/PiG/ai"

	browsersvc "yishan/apps/cli/internal/browser"
	"yishan/apps/cli/internal/nativeagent/canceltest"
)

func TestTools_SendTheirOpTabAndArguments(t *testing.T) {
	tests := []struct {
		name, tool, input string
		op                browsersvc.Op
		tabID, args       string
		result            string
	}{
		{"list", "browser_list", `{}`, browsersvc.OpList, "", `{}`, `{"tabs":[]}`},
		{"open", "browser_open", `{"url":"localhost:3000","tabId":"t1"}`, browsersvc.OpOpen, "t1",
			`{"url":"localhost:3000"}`, `{"tabId":"t1","url":"http://localhost:3000/"}`},
		{"reload", "browser_reload", `{"tabId":"t2"}`, browsersvc.OpReload, "t2", `{}`, `{"tabId":"t2"}`},
		{"console", "browser_console", `{"tabId":"t1","levels":["error"],"limit":5}`, browsersvc.OpConsole, "t1",
			`{"levels":["error"],"limit":5}`, `{"tabId":"t1","entries":[]}`},
		{"network list", "browser_network", `{"failedOnly":false,"urlContains":"/api"}`, browsersvc.OpNetwork, "",
			`{"failedOnly":false,"urlContains":"/api"}`, `{"tabId":"t1","requests":[]}`},
		{"network body", "browser_network", `{"requestId":"r9","maxLength":100}`, browsersvc.OpResponseBody, "",
			`{"maxLength":100,"requestId":"r9"}`, `{"tabId":"t1","body":"{}"}`},
		{"snapshot", "browser_snapshot", `{"selector":"main"}`, browsersvc.OpSnapshot, "", `{"selector":"main"}`,
			`{"tabId":"t1","text":"- main"}`},
		{"eval", "browser_eval", `{"expression":"1 + 1","tabId":"t1"}`, browsersvc.OpEvaluate, "t1",
			`{"expression":"1 + 1"}`, `{"tabId":"t1","value":"2","type":"number"}`},
		{"click", "browser_click", `{"ref":12}`, browsersvc.OpClick, "", `{"ref":12}`, `{"tabId":"t1"}`},
		{"type", "browser_type", `{"ref":12,"text":"hi","clear":true,"submit":true}`, browsersvc.OpType, "",
			`{"ref":12,"text":"hi","clear":true,"submit":true}`, `{"tabId":"t1"}`},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			backend := &fakeBackend{result: tt.result}
			if _, err := run(t, backend, tt.tool, tt.input); err != nil {
				t.Fatalf("run: %v", err)
			}
			call := backend.calls[0]
			if call.WorkspaceID != "ws" || call.Op != tt.op || call.TabID != tt.tabID {
				t.Fatalf("call = %+v", call)
			}
			if got := argsOf(t, call); got != tt.args {
				t.Fatalf("args = %s, want %s", got, tt.args)
			}
		})
	}
}

func TestScreenshot_ReturnsTheImageAfterItsText(t *testing.T) {
	backend := &fakeBackend{result: `{"tabId":"t1","data":"aGVsbG8=","mimeType":"image/png","width":3,"height":2}`}
	result, err := run(t, backend, "browser_screenshot", `{"fullPage":true}`)
	if err != nil {
		t.Fatalf("run: %v", err)
	}
	if text := textOf(t, result); text != "Screenshot of tab t1 (3×2)." {
		t.Fatalf("text = %q", text)
	}
	image, ok := result.Content[1].(ai.ImageContent)
	if !ok || image.Data != "aGVsbG8=" || image.MimeType != "image/png" {
		t.Fatalf("image = %#v", result.Content[1])
	}
	if got := argsOf(t, backend.calls[0]); got != `{"fullPage":true}` {
		t.Fatalf("args = %s", got)
	}
}

func TestScreenshot_RefusesAResultWithoutAnImage(t *testing.T) {
	backend := &fakeBackend{result: `{"tabId":"t1","data":"","mimeType":"image/png"}`}
	if _, err := run(t, backend, "browser_screenshot", `{}`); err == nil {
		t.Fatal("an empty image was accepted")
	}
}

func TestTools_RefuseWithoutAWorkspace(t *testing.T) {
	backend := &fakeBackend{}
	for _, definition := range Tools(backend, "") {
		_, err := definition.Execute(context.Background(), "call-1", json.RawMessage(`{"url":"x"}`), nil)
		if !errors.Is(err, errNoWorkspace) {
			t.Fatalf("%s: err = %v, want errNoWorkspace", definition.Name, err)
		}
	}
	if len(backend.calls) != 0 {
		t.Fatalf("calls = %d, want none", len(backend.calls))
	}
}

func TestTools_NameTheToolInTheirErrors(t *testing.T) {
	backend := &fakeBackend{err: errors.New("the Yishan desktop app is not open")}
	_, err := run(t, backend, "browser_console", `{}`)
	if err == nil || !strings.HasPrefix(err.Error(), "browser_console: the Yishan desktop app is not open") {
		t.Fatalf("err = %v", err)
	}
}

func TestTools_CutLongResults(t *testing.T) {
	text := strings.Repeat("a", maxResultBytes+10)
	backend := &fakeBackend{result: `{"tabId":"t1","text":"` + text + `"}`}
	result, err := run(t, backend, "browser_snapshot", `{}`)
	if err != nil {
		t.Fatalf("run: %v", err)
	}
	if got := textOf(t, result); len(got) > maxResultBytes+20 || !strings.HasSuffix(got, "(cut short)") {
		t.Fatalf("result is %d bytes", len(got))
	}
}

func TestDefinitions_HaveSchemas(t *testing.T) {
	for _, definition := range Definitions() {
		if definition.Parameters == nil || definition.Description == "" {
			t.Fatalf("%s has no schema or description", definition.Name)
		}
	}
	if len(Definitions()) != 10 {
		t.Fatalf("tools = %d, want 10", len(Definitions()))
	}
}

// blockingBackend blocks every call until its context ends.
type blockingBackend struct{ *canceltest.Blocker }

func (b blockingBackend) Call(ctx context.Context, _ browsersvc.Call) (json.RawMessage, error) {
	return nil, b.Block(ctx)
}

func TestTools_StopWhenTheirContextEnds(t *testing.T) {
	for _, definition := range Definitions() {
		t.Run(definition.Name, func(t *testing.T) {
			backend := blockingBackend{canceltest.NewBlocker()}
			tool := Tools(backend, "ws")
			for _, candidate := range tool {
				if candidate.Name != definition.Name {
					continue
				}
				canceltest.Check(t, backend.Started(), func(ctx context.Context) error {
					_, err := candidate.Execute(ctx, "call-1", json.RawMessage(`{"url":"http://x"}`), nil)
					return err
				})
			}
		})
	}
}

// fakeCaller records a daemon RPC call.
type fakeCaller struct {
	method string
	params any
}

func (c *fakeCaller) CallContext(_ context.Context, method string, params any, out any) error {
	c.method, c.params = method, params
	return json.Unmarshal([]byte(`{"tabs":[]}`), out)
}

func TestRPCBackend_CallsBrowserCall(t *testing.T) {
	caller := &fakeCaller{}
	raw, err := RPCBackend{Caller: caller}.Call(context.Background(),
		browsersvc.Call{WorkspaceID: "ws", TabID: "t1", Op: browsersvc.OpList, Args: struct{}{}})
	if err != nil || string(raw) != `{"tabs":[]}` {
		t.Fatalf("result = %s, %v", raw, err)
	}
	params, ok := caller.params.(browsersvc.CallParams)
	if caller.method != "browser.call" || !ok || params.WorkspaceID != "ws" || params.TabID != "t1" ||
		string(params.Args) != "{}" {
		t.Fatalf("call = %s %#v", caller.method, caller.params)
	}
}
