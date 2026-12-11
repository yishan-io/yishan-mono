package service

import (
	"sync"

	"github.com/MichaelKinsy/PiG/coding"
	"github.com/MichaelKinsy/PiG/coding/extension"

	"yishan/apps/cli/internal/nativeagent/ext/automationtool"
	"yishan/apps/cli/internal/nativeagent/ext/browser"
	"yishan/apps/cli/internal/nativeagent/ext/codegraph"
	"yishan/apps/cli/internal/nativeagent/ext/lsp"
	"yishan/apps/cli/internal/nativeagent/ext/memory"
	"yishan/apps/cli/internal/nativeagent/ext/task"
	"yishan/apps/cli/internal/nativeagent/ext/webfetch"
	"yishan/apps/cli/internal/nativeagent/ext/workspace"
)

// bashDescription stands in for PiG's, which it does not export.
const bashDescription = "Run a shell command in the working directory."

// toolCatalog is every tool a role may list, built from the tools' own
// definitions: PiG's built-ins, then the agent's extensions. Agent is not
// one (subagents do not delegate), and ask_user every role gets anyway.
// Some of them only some sessions hold, such as the workspace tools.
var toolCatalog = sync.OnceValue(func() []AgentToolInfo {
	builtins := []extension.ToolDefinition{
		coding.CreateReadToolDefinition("", nil),
		{Name: "bash", Description: bashDescription},
		coding.CreateEditToolDefinition("", nil),
		coding.CreateWriteToolDefinition("", nil),
		coding.CreateGrepToolDefinition("", nil),
		coding.CreateFindToolDefinition("", nil),
		coding.CreateLsToolDefinition("", nil),
	}
	groups := [][]extension.ToolDefinition{
		builtins, memory.Definitions(), task.Definitions(), workspace.Definitions(),
		automationtool.Definitions(), browser.Definitions(), lsp.Definitions(), codegraph.Definitions(),
		webfetch.Definitions(),
	}
	var out []AgentToolInfo
	for _, group := range groups {
		for _, definition := range group {
			out = append(out, AgentToolInfo{Name: definition.Name, Description: definition.Description})
		}
	}
	return out
})

func toolNames(tools []AgentToolInfo) []string {
	names := make([]string, 0, len(tools))
	for _, tool := range tools {
		names = append(names, tool.Name)
	}
	return names
}
