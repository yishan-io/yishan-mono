package memory

import (
	"context"

	agentrun "yishan/apps/cli/internal/agent/run"
)

// Shared application contract types for the memory package. Workflow-specific
// types live near their behavior: DB row types in db.go, reconcile input in
// reconcile.go, search result in search.go, session transcript types in
// agent/transcript, summarizer types in summarizer.go, persona types in
// persona_sections.go / persona_summarizer.go, budget limits in budget.go.

// ErrAgentNotFound is returned by RunAgentFunc when the agent binary cannot be
// located on the system. Callers should treat this as a configuration issue
// (agent not installed) and skip gracefully rather than reporting an error.
var ErrAgentNotFound = agentrun.ErrAgentNotFound

// SummarizerConfig controls the automatic post-session summarizer, which
// always runs on the built-in Pi agent. Model is optional; when empty Pi's
// default model is used.
type SummarizerConfig struct {
	Enabled              bool
	DisableProjectMemory bool
	DisablePersona       bool
	Model                string
}

// RunAgentFunc runs a non-interactive agent prompt and returns its text output.
// workDir is the working directory for the agent process; pass the workspace
// path so the agent uses the correct project context for config discovery.
// The memory package accepts this as a dependency so it doesn't need to know
// about agentcmd directly (avoids import cycle).
type RunAgentFunc func(ctx context.Context, agentKind, model, prompt, workDir string) (string, error)
