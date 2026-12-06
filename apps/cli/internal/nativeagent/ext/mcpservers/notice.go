package mcpservers

import (
	"context"
	"encoding/json"
	"errors"
	"strings"

	"github.com/MichaelKinsy/PiG/coding/extension"
)

// settingsHint is where Yishan fixes MCP servers and signs in to them.
const settingsHint = "Open Settings > Customize > MCP servers"

// terminalHints are the extension's directions to PiG's /mcp command, which
// Yishan leaves out, and what each becomes.
var terminalHints = strings.NewReplacer(
	"Run /mcp to fix.", settingsHint+" to fix them.",
	"Run /mcp to sign in.", settingsHint+" to sign in.",
)

// UserNotice is a message of the MCP extension as Yishan shows it: one that
// sends the user to the /mcp command sends them to Settings instead. Other
// messages are returned unchanged.
func UserNotice(message string) string {
	if !strings.Contains(message, "/mcp") {
		return message
	}
	return terminalHints.Replace(message)
}

// withUserNotices makes a tool's errors direct the user, and the model that
// reads them, to Settings rather than to /mcp.
func withUserNotices(definition extension.ToolDefinition) extension.ToolDefinition {
	execute := definition.Execute
	if execute == nil {
		return definition
	}
	definition.Execute = func(
		ctx context.Context,
		toolCallID string,
		params json.RawMessage,
		onUpdate extension.AgentToolUpdateCallback,
	) (extension.AgentToolResult, error) {
		result, err := execute(ctx, toolCallID, params, onUpdate)
		if err != nil {
			if notice := UserNotice(err.Error()); notice != err.Error() {
				err = errors.New(notice)
			}
		}
		return result, err
	}
	return definition
}
