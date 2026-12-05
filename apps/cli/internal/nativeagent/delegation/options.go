package delegation

import (
	"slices"

	"yishan/apps/cli/internal/nativeagent/ext/ask"
	"yishan/apps/cli/internal/nativeagent/role"
	"yishan/apps/cli/internal/nativeagent/session"
)

// childOptions opens the run's child session: the role's model, reasoning
// level and tools, or else the parent's model and level and its tools.
func childOptions(run *activeRun, port *yieldingPort) session.OpenOptions {
	req, r := run.req, run.role
	opts := session.OpenOptions{
		SessionID:     run.start.ChildSessionID,
		CWD:           req.CWD,
		Model:         run.parentModel,
		ThinkingLevel: run.parentThinking,
		Tools:         childTools(r, req.UI != nil),
		Scope:         req.Scope,
		Child: &session.Child{
			ParentID: req.Parent.ID(), ParentCWD: run.parentCWD, Role: r.Name, Prompt: r.Prompt,
		},
	}
	if provider, id := r.ModelRef(); provider != "" {
		opts.Model = session.ModelRef{Provider: provider, ID: id}
	}
	if r.Thinking != "" {
		opts.ThinkingLevel = r.Thinking
	}
	if port != nil {
		opts.UI = port
	}
	return opts
}

// childTools is the role's allowlist plus ask_user when someone can answer:
// asking the user is open to every role. Nil keeps the parent's tools.
func childTools(r role.Role, canAsk bool) []string {
	if r.Tools == nil {
		return nil
	}
	tools := slices.Clone(r.Tools)
	if canAsk && !slices.Contains(tools, ask.ToolName) {
		tools = append(tools, ask.ToolName)
	}
	return tools
}
