package browser

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/MichaelKinsy/PiG/coding/extension"

	browsersvc "yishan/apps/cli/internal/browser"
)

// fakeBackend records the calls it gets and answers with a canned result.
type fakeBackend struct {
	calls  []browsersvc.Call
	result string
	err    error
}

func (b *fakeBackend) Call(_ context.Context, call browsersvc.Call) (json.RawMessage, error) {
	b.calls = append(b.calls, call)
	return json.RawMessage(b.result), b.err
}

// run executes the named tool of a session in workspace "ws".
func run(t *testing.T, backend Backend, name, args string) (extension.AgentToolResult, error) {
	t.Helper()
	for _, definition := range Tools(backend, "ws") {
		if definition.Name == name {
			return definition.Execute(context.Background(), "call-1", json.RawMessage(args), nil)
		}
	}
	t.Fatalf("no tool %s", name)
	return extension.AgentToolResult{}, nil
}

func textOf(t *testing.T, result extension.AgentToolResult) string {
	t.Helper()
	text, ok := result.Content[0].(ai.TextContent)
	if !ok {
		t.Fatalf("first content is %T, want text", result.Content[0])
	}
	return text.Text
}

func argsOf(t *testing.T, call browsersvc.Call) string {
	t.Helper()
	raw, err := json.Marshal(call.Args)
	if err != nil {
		t.Fatalf("encode args: %v", err)
	}
	return string(raw)
}
