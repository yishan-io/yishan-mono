package codegraph

import "github.com/MichaelKinsy/PiG/coding/extension"

// tools is pi-codegraph's eight-tool contract, in its order.
var tools = []tool{
	{
		name: "codegraph_search", label: "Search CodeGraph",
		description: "Search indexed symbols by name, kind, or structural-code query.",
		defaults:    map[string]any{"limit": 10},
	},
	{
		name: "codegraph_callers", label: "Find Callers", description: "Find symbols that call a selected symbol.",
		defaults: map[string]any{"limit": 20},
	},
	{
		name: "codegraph_callees", label: "Find Callees", description: "Find symbols called by a selected symbol.",
		defaults: map[string]any{"limit": 20},
	},
	{
		name: "codegraph_impact", label: "Analyze Impact",
		description: "Analyze the structural impact of changing a symbol.",
		defaults:    map[string]any{"depth": 2},
	},
	{
		name: "codegraph_explore", label: "Explore Code",
		description: "Explore code structure relevant to a natural-language query.",
		defaults:    map[string]any{"maxFiles": 12},
	},
	{
		name: "codegraph_node", label: "Inspect Symbol",
		description: "Inspect one indexed symbol and optionally include its source code.",
		defaults:    map[string]any{"includeCode": false},
	},
	{name: "codegraph_status", label: "CodeGraph Status", description: "Show CodeGraph index and project status."},
	{
		name: "codegraph_files", label: "List CodeGraph Files",
		description: "List indexed project files in a tree, flat, or grouped format.",
		defaults:    map[string]any{"format": "tree", "includeMetadata": true},
	},
}

// Definitions lists the tools the extension registers, as a settings page
// shows them; they are not for running.
func Definitions() []extension.ToolDefinition {
	definitions := make([]extension.ToolDefinition, 0, len(tools))
	for _, t := range tools {
		definitions = append(definitions, t.definition(nil, ""))
	}
	return definitions
}
