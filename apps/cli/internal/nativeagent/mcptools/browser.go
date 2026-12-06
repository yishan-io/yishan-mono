package mcptools

import (
	"context"
	"encoding/base64"
	"encoding/json"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/MichaelKinsy/PiG/coding/extension"
	"github.com/modelcontextprotocol/go-sdk/mcp"

	browsertool "yishan/apps/cli/internal/nativeagent/ext/browser"
)

// RegisterBrowser adds the Yishan agent's browser tools for the tabs of
// workspaceID (with none, they refuse every call), calling the daemon over caller.
func RegisterBrowser(server *mcp.Server, caller browsertool.Caller, workspaceID string) {
	for _, definition := range browsertool.Tools(browsertool.RPCBackend{Caller: caller}, workspaceID) {
		server.AddTool(&mcp.Tool{
			Name:        definition.Name,
			Title:       definition.Label,
			Description: definition.Description,
			InputSchema: definition.Parameters,
		}, contentToolHandler(definition))
	}
}

// contentToolHandler runs a tool and returns its text and images.
func contentToolHandler(definition extension.ToolDefinition) mcp.ToolHandler {
	return func(ctx context.Context, req *mcp.CallToolRequest) (*mcp.CallToolResult, error) {
		arguments := req.Params.Arguments
		if len(arguments) == 0 {
			arguments = json.RawMessage("{}")
		}
		result, err := definition.Execute(ctx, "", arguments, nil)
		if err != nil {
			return textErrorResult(err.Error()), nil
		}
		return &mcp.CallToolResult{Content: mcpContent(result.Content)}, nil
	}
}

// mcpContent converts text and image blocks; other blocks are left out.
func mcpContent(blocks []ai.ToolResultMessageContent) []mcp.Content {
	content := make([]mcp.Content, 0, len(blocks))
	for _, block := range blocks {
		switch block := block.(type) {
		case ai.TextContent:
			content = append(content, &mcp.TextContent{Text: block.Text})
		case ai.ImageContent:
			data, err := base64.StdEncoding.DecodeString(block.Data)
			if err != nil {
				content = append(content, &mcp.TextContent{Text: "(an image could not be decoded)"})
				continue
			}
			content = append(content, &mcp.ImageContent{Data: data, MIMEType: block.MimeType})
		}
	}
	return content
}
