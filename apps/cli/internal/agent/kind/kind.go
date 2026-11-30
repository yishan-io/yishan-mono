// Package agentkind defines the canonical agent kind string constants shared
// across the yishan CLI. Must stay in sync with packages/core/src/agentKinds.ts.
package kind

const (
	OpenCode = "opencode"
	Claude   = "claude"
	Codex    = "codex"
	Gemini   = "gemini"
	Pi       = "pi"
	Copilot  = "copilot"
	Cursor   = "cursor"
)

// All is the full list of supported agent kinds.
var All = []string{OpenCode, Claude, Codex, Gemini, Pi, Copilot, Cursor}

// WithTokenTracking lists agents whose local scanners produce token usage data.
var WithTokenTracking = []string{OpenCode, Claude, Codex, Pi}
