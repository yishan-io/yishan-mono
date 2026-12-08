package mcptools

import (
	"context"
	"encoding/json"
	"strings"
	"sync/atomic"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/MichaelKinsy/PiG/coding/extension"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

// toolHandler runs definition for an MCP call: its text is the result, an
// error is an error result, and its partial results go to the client as
// progress notifications.
func toolHandler(definition extension.ToolDefinition) mcp.ToolHandler {
	return func(ctx context.Context, req *mcp.CallToolRequest) (*mcp.CallToolResult, error) {
		arguments := req.Params.Arguments
		if len(arguments) == 0 {
			arguments = json.RawMessage("{}")
		}
		result, err := definition.Execute(ctx, "", arguments, progressNotifier(ctx, req))
		if err != nil {
			return textErrorResult(err.Error()), nil
		}
		return textResult(resultText(result)), nil
	}
}

// progressNotifier sends each partial result as a progress notification;
// nil when the request has no progress token.
func progressNotifier(ctx context.Context, req *mcp.CallToolRequest) extension.AgentToolUpdateCallback {
	token := req.Params.GetProgressToken()
	if token == nil || req.Session == nil {
		return nil
	}
	var step atomic.Int64
	return func(partial extension.AgentToolResult) {
		_ = req.Session.NotifyProgress(ctx, &mcp.ProgressNotificationParams{
			ProgressToken: token,
			Progress:      float64(step.Add(1)),
			Message:       resultText(partial),
		})
	}
}

func resultText(result extension.AgentToolResult) string {
	var text []string
	for _, content := range result.Content {
		if block, ok := content.(ai.TextContent); ok {
			text = append(text, block.Text)
		}
	}
	return strings.Join(text, "\n")
}

func textResult(text string) *mcp.CallToolResult {
	return &mcp.CallToolResult{Content: []mcp.Content{&mcp.TextContent{Text: text}}}
}

func textErrorResult(text string) *mcp.CallToolResult {
	return &mcp.CallToolResult{Content: []mcp.Content{&mcp.TextContent{Text: text}}, IsError: true}
}
