// Package mcptools serves the Yishan agent's own tools over MCP, for agents
// such as Claude Code that reach Yishan through `yishan mcp`.
package mcptools

import (
	"context"
	"encoding/json"
	"strings"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/MichaelKinsy/PiG/coding/extension"
	"github.com/modelcontextprotocol/go-sdk/mcp"

	memorytool "yishan/apps/cli/internal/nativeagent/ext/memory"
	"yishan/apps/cli/internal/nativeagent/ext/pullrequest"
	"yishan/apps/cli/internal/nativeagent/ext/schedulejob"
	"yishan/apps/cli/internal/nativeagent/ext/task"
	"yishan/apps/cli/internal/nativeagent/skills"
)

// Instructions tell the client how to use the task tools, how to hand a task
// to a new workspace, when to track a pull request and how to use the memory
// tools, as the Yishan agent's prompt and skill do; with scheduledJobs, also
// how to use the scheduled job tools.
func Instructions(scheduledJobs bool) string {
	parts := []string{task.Guide(), "Pull requests:\n- " + pullrequest.Guide, memorytool.Guide()}
	if scheduledJobs {
		parts = append(parts, schedulejob.Guide())
	}
	if delegation, err := skills.Instructions("delegating-task"); err == nil {
		parts = append(parts, delegation)
	}
	return strings.Join(parts, "\n\n")
}

// RegisterTasks adds the Yishan agent's task tools, scoped to projectID (the
// global tasks when empty), calling the daemon over caller.
func RegisterTasks(server *mcp.Server, caller task.Caller, projectID string) {
	for _, definition := range task.Tools(task.RPCBackend{Caller: caller}, projectID) {
		server.AddTool(&mcp.Tool{
			Name:        definition.Name,
			Title:       definition.Label,
			Description: definition.Description,
			InputSchema: definition.Parameters,
		}, taskToolHandler(definition))
	}
}

func taskToolHandler(definition extension.ToolDefinition) mcp.ToolHandler {
	return func(ctx context.Context, req *mcp.CallToolRequest) (*mcp.CallToolResult, error) {
		arguments := req.Params.Arguments
		if len(arguments) == 0 {
			arguments = json.RawMessage("{}")
		}
		result, err := definition.Execute(ctx, "", arguments, nil)
		if err != nil {
			return textErrorResult(err.Error()), nil
		}
		var text []string
		for _, content := range result.Content {
			if block, ok := content.(ai.TextContent); ok {
				text = append(text, block.Text)
			}
		}
		return textResult(strings.Join(text, "\n")), nil
	}
}

func textResult(text string) *mcp.CallToolResult {
	return &mcp.CallToolResult{Content: []mcp.Content{&mcp.TextContent{Text: text}}}
}

func textErrorResult(text string) *mcp.CallToolResult {
	return &mcp.CallToolResult{Content: []mcp.Content{&mcp.TextContent{Text: text}}, IsError: true}
}
