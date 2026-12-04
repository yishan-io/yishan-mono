// Package codegraph is the Yishan agent's native CodeGraph tools: structural
// code navigation over a project the `codegraph` CLI indexed. The eight tools
// have pi-codegraph's names, inputs and descriptions; each call runs a
// short-lived `codegraph serve --mcp` for the project and stops it afterwards.
package codegraph

import (
	"context"
	"embed"
	"encoding/json"

	"github.com/MichaelKinsy/PiG/coding/extension"

	"yishan/apps/cli/internal/nativeagent/ext/toolschema"
)

// schemas holds the tools' input schemas, one formatted JSON file per tool.
//
//go:embed schemas/*.json
var schemas embed.FS

// guidance is pi-codegraph's prompt rule for structural navigation.
const guidance = "Use CodeGraph first for structural code navigation. For broad questions, start with " +
	"codegraph_explore. If codegraph_search returns no results, try codegraph_explore, codegraph_files, or " +
	"codegraph_node before falling back. Use grep or direct file reads only when CodeGraph results are " +
	"insufficient or you need literal text matching."

// Caller runs one CodeGraph MCP tool call for a project and returns its text.
type Caller interface {
	// Available reports whether calls can run; without it the tools are left out.
	Available() bool
	Call(ctx context.Context, projectPath, tool string, arguments map[string]any) (string, error)
}

// Extension registers the CodeGraph tools for a session working in cwd.
func Extension(caller Caller, cwd string) extension.InlineExtension {
	return extension.NamedInlineExtension{
		Name:   "ys-codegraph",
		Hidden: true,
		Factory: func(api extension.API) error {
			for _, t := range tools {
				api.RegisterTool(t.definition(caller, cwd))
			}
			return nil
		},
	}
}

type tool struct {
	name, label, description string
	// defaults are sent for the inputs the model leaves out, as pi-codegraph does.
	defaults map[string]any
}

func (t tool) definition(caller Caller, cwd string) extension.ToolDefinition {
	return extension.ToolDefinition{
		Name:          t.name,
		Label:         t.label,
		Description:   t.description,
		PromptSnippet: "Use " + t.name + " for CodeGraph structural code navigation.",
		PromptGuidelines: []string{
			"Use " + t.name + " when its structural code-navigation result is more precise than text search.",
			guidance,
		},
		Parameters: toolschema.Load(schemas, t.name),
		Execute: func(
			ctx context.Context, _ string, raw json.RawMessage, _ extension.AgentToolUpdateCallback,
		) (extension.AgentToolResult, error) {
			return t.run(ctx, caller, cwd, raw)
		},
	}
}
