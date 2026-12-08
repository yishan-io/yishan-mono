// Package mcptools serves the Yishan agent's own tools over MCP, for agents
// such as Claude Code that reach Yishan through `yishan mcp`.
package mcptools

import (
	"strings"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	memorytool "yishan/apps/cli/internal/nativeagent/ext/memory"
	"yishan/apps/cli/internal/nativeagent/ext/pullrequest"
	"yishan/apps/cli/internal/nativeagent/ext/schedulejob"
	"yishan/apps/cli/internal/nativeagent/ext/task"
	"yishan/apps/cli/internal/nativeagent/ext/workspace"
	"yishan/apps/cli/internal/nativeagent/skills"
)

// Instructions tell the client how to use the task and workspace tools, how
// to hand a task to a new workspace, when to track a pull request and how to
// use the memory tools, as the Yishan agent's prompt and skill do; with
// scheduledJobs, also how to use the scheduled job tools.
func Instructions(scheduledJobs bool) string {
	parts := []string{
		task.Guide(), workspace.Guide(), "Pull requests:\n- " + pullrequest.Guide, memorytool.Guide(),
	}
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
		}, toolHandler(definition))
	}
}
