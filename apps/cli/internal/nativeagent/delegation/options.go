package delegation

import (
	"slices"

	"yishan/apps/cli/internal/nativeagent/ext/ask"
	"yishan/apps/cli/internal/nativeagent/role"
	"yishan/apps/cli/internal/nativeagent/session"
)

// childOptions opens the run's child session with the role's model, reasoning
// level and tools. A role without a model follows the parent's model and
// level; a role that picks a model but no level runs at that model's default.
// A role that declares read access opens read-only; one that infers it does
// not.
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
			ReadOnly: r.Access == role.AccessRead,
		},
	}
	if provider, id := r.ModelRef(); provider != "" {
		opts.Model = session.ModelRef{Provider: provider, ID: id}
		// Empty lets the session resolve the model's own default level.
		opts.ThinkingLevel = ""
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
