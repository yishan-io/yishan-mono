package session

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"

	"github.com/MichaelKinsy/PiG/agent"
	"github.com/MichaelKinsy/PiG/ai"
	"github.com/MichaelKinsy/PiG/coding"
	"github.com/MichaelKinsy/PiG/coding/extension"

	"yishan/apps/cli/internal/nativeagent/ext/ask"
)

// sideTools are the tools a side question may run: they read or search and
// change nothing. Every other tool is refused, also one added later or by an
// MCP server.
var sideTools = []string{
	"read", "grep", "find", "ls",
	"codegraph_callees", "codegraph_callers", "codegraph_explore", "codegraph_files", "codegraph_impact",
	"codegraph_node", "codegraph_search", "codegraph_status",
	"memory_read", "memory_search",
	"task_list", "task_read", "task_search",
	"web_fetch",
	"workspace_find", "workspace_list",
}

// ReadOnlyTools are the tools of a session that may only read: those of a
// side question, and asking the user.
func ReadOnlyTools() []string {
	return append(slices.Clone(sideTools), ask.ToolName)
}

// refuseUnlessSideTool ends the call of a tool that is not on the list before
// the tool, or a question about a permission for it, starts.
func refuseUnlessSideTool(_ context.Context, call agent.BeforeToolCallContext) *agent.BeforeToolCallResult {
	if slices.Contains(sideTools, call.ToolCall.Name) {
		return nil
	}
	return &agent.BeforeToolCallResult{
		Block: true,
		Reason: call.ToolCall.Name + " was refused: a side question can only read and search. " +
			"Answer with what you can read, and say what you could not do.",
	}
}

// withSearchTools adds the built-in search tools that tools lacks: the main
// session searches with bash, which a side question may not run. They come
// last, so a provider that takes new tools in the middle of a conversation
// keeps the conversation before them cached.
func withSearchTools(tools []agent.AgentTool, cwd string) ([]agent.AgentTool, error) {
	tools = slices.Clone(tools)
	for _, definition := range []extension.ToolDefinition{
		coding.CreateGrepToolDefinition(cwd, nil),
		coding.CreateFindToolDefinition(cwd, nil),
		coding.CreateLsToolDefinition(cwd, nil),
	} {
		if slices.ContainsFunc(tools, func(t agent.AgentTool) bool { return t.Name() == definition.Name }) {
			continue
		}
		tool := definedTool{definition: definition}
		if err := json.Unmarshal(definition.Parameters, &tool.parameters); err != nil {
			return nil, fmt.Errorf("read the schema of %s: %w", definition.Name, err)
		}
		tools = append(tools, tool)
	}
	return tools, nil
}

// sideRules tells the model what a side question is and which of its tools run.
func sideRules(tools []agent.AgentTool) string {
	var usable []string
	for _, tool := range tools {
		if slices.Contains(sideTools, tool.Name()) {
			usable = append(usable, tool.Name())
		}
	}
	return fmt.Sprintf("This is a side question about the conversation above. Only answer it: do not continue the "+
		"work of the conversation. You can read and search, but change nothing. Of your tools only these run here: "+
		"%s. Any other call is refused.", strings.Join(usable, ", "))
}

// definedTool runs a tool from its definition, outside a session's registry.
type definedTool struct {
	definition extension.ToolDefinition
	parameters map[string]any
}

func (t definedTool) Name() string  { return t.definition.Name }
func (t definedTool) Label() string { return t.definition.Label }

func (t definedTool) Schema() ai.ToolSchema {
	return ai.ToolSchema{Name: t.definition.Name, Description: t.definition.Description, Parameters: t.parameters}
}

func (t definedTool) ExecutionMode() agent.ToolExecutionMode { return agent.ToolModeParallel }

func (t definedTool) Execute(
	ctx context.Context, id string, params json.RawMessage, onUpdate agent.ToolUpdateCallback,
) (agent.AgentToolResult, error) {
	return t.definition.Execute(ctx, id, params, onUpdate)
}
