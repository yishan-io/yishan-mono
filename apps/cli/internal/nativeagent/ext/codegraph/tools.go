package codegraph

const symbolKinds = `["function", "method", "class", "interface", "type", "variable", "route", "component"]`

// tools is pi-codegraph's eight-tool contract, in its order.
var tools = []tool{
	{
		name: "codegraph_search", label: "Search CodeGraph",
		description: "Search indexed symbols by name, kind, or structural-code query.",
		properties: `"query": {"type": "string", "description": "Symbol or structural-code query."}, ` +
			`"kind": {"type": "string", "enum": ` + symbolKinds + `}, "limit": {"type": "number", "default": 10}`,
		defaults: map[string]any{"limit": 10},
	},
	{
		name: "codegraph_callers", label: "Find Callers", description: "Find symbols that call a selected symbol.",
		properties: `"symbol": {"type": "string", "description": "Symbol whose callers to find."}, ` +
			`"limit": {"type": "number", "default": 20}`,
		defaults: map[string]any{"limit": 20},
	},
	{
		name: "codegraph_callees", label: "Find Callees", description: "Find symbols called by a selected symbol.",
		properties: `"symbol": {"type": "string", "description": "Symbol whose callees to find."}, ` +
			`"limit": {"type": "number", "default": 20}`,
		defaults: map[string]any{"limit": 20},
	},
	{
		name: "codegraph_impact", label: "Analyze Impact",
		description: "Analyze the structural impact of changing a symbol.",
		properties: `"symbol": {"type": "string", "description": "Symbol whose impact to analyze."}, ` +
			`"depth": {"type": "number", "default": 2}`,
		defaults: map[string]any{"depth": 2},
	},
	{
		name: "codegraph_explore", label: "Explore Code",
		description: "Explore code structure relevant to a natural-language query.",
		properties: `"query": {"type": "string", "description": "Structural-code query to explore."}, ` +
			`"maxFiles": {"type": "number", "default": 12}`,
		defaults: map[string]any{"maxFiles": 12},
	},
	{
		name: "codegraph_node", label: "Inspect Symbol",
		description: "Inspect one indexed symbol and optionally include its source code.",
		properties: `"symbol": {"type": "string", "description": "Symbol to inspect."}, ` +
			`"includeCode": {"type": "boolean", "default": false}`,
		defaults: map[string]any{"includeCode": false},
	},
	{name: "codegraph_status", label: "CodeGraph Status", description: "Show CodeGraph index and project status."},
	{
		name: "codegraph_files", label: "List CodeGraph Files",
		description: "List indexed project files in a tree, flat, or grouped format.",
		properties: `"path": {"type": "string", "description": "Project-relative path to list."}, ` +
			`"pattern": {"type": "string", "description": "Glob pattern to filter files."}, ` +
			`"format": {"type": "string", "enum": ["tree", "flat", "grouped"], "default": "tree"}, ` +
			`"includeMetadata": {"type": "boolean", "default": true}, "maxDepth": {"type": "number"}`,
		defaults: map[string]any{"format": "tree", "includeMetadata": true},
	},
}
