package mcpservers

import (
	"context"
	"encoding/json"
	"errors"
	"testing"

	"github.com/MichaelKinsy/PiG/coding/extension"
)

func TestUserNoticeSendsToSettings(t *testing.T) {
	cases := map[string]string{
		"MCP servers need attention:\n  linear: needs sign-in\nRun /mcp to fix.": "MCP servers need attention:\n" +
			"  linear: needs sign-in\nOpen Settings > Customize > MCP servers to fix them.",
		`MCP server "linear" requires sign-in. Run /mcp to sign in.`: `MCP server "linear" requires sign-in. ` +
			"Open Settings > Customize > MCP servers to sign in.",
		"saved": "saved",
	}
	for message, want := range cases {
		if got := UserNotice(message); got != want {
			t.Errorf("UserNotice(%q) = %q, want %q", message, got, want)
		}
	}
}

func TestToolErrorsSendToSettings(t *testing.T) {
	definition := withUserNotices(extension.ToolDefinition{
		Execute: func(
			context.Context, string, json.RawMessage, extension.AgentToolUpdateCallback,
		) (extension.AgentToolResult, error) {
			return extension.AgentToolResult{}, errors.New(`MCP server "x" requires sign-in. Run /mcp to sign in.`)
		},
	})
	_, err := definition.Execute(context.Background(), "1", nil, nil)
	want := `MCP server "x" requires sign-in. Open Settings > Customize > MCP servers to sign in.`
	if err == nil || err.Error() != want {
		t.Fatalf("error = %v, want %q", err, want)
	}
}
