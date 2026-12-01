package summarize

import (
	"context"

	agentrun "yishan/apps/cli/internal/agent/run"
)

// ErrAgentNotFound is returned by RunAgentFunc when the agent binary cannot be
// located on the system. Callers should treat this as a configuration issue
// (agent not installed) and skip gracefully rather than reporting an error.
var ErrAgentNotFound = agentrun.ErrAgentNotFound

// SummarizerConfig controls the automatic post-session summarizer, which
// always runs on the built-in Pi agent. Enabled switches workspace (project)
// memory summaries only; the daily persona batch always runs. Model is
// optional and shared by both; when empty Pi's default model is used.
type SummarizerConfig struct {
	Enabled bool
	Model   string
}

// RunAgentFunc runs a non-interactive agent prompt and returns its text output.
// workDir is the working directory for the agent process; pass the workspace
// path so the agent uses the correct project context for config discovery.
type RunAgentFunc func(ctx context.Context, agentKind, model, prompt, workDir string) (string, error)
