package service

import (
	"context"
	"errors"

	"yishan/apps/cli/internal/agent/claudestream"
	"yishan/apps/cli/internal/rpc"
)

// claudeUnsupported are the session calls a Claude Code session does not
// serve; its snapshot lists them so clients hide their controls.
var claudeUnsupported = []string{
	MethodAgentSessionRename, MethodAgentSessionStartSubagent, MethodAgentSessionContinueSubagent,
}

// setModel switches the model; ref.ID is a model value the CLI takes, such
// as "opus".
func (r claudeRuntime) setModel(ctx context.Context, ref ModelRef) (ModelInfo, error) {
	model, err := r.s.SetModel(ctx, ref.ID)
	if err != nil {
		return ModelInfo{}, claudeRPCError(err)
	}
	return toClaudeModelInfo(model), nil
}

// setThinkingLevel sets Claude Code's effort level, which takes the place of
// the thinking level.
func (r claudeRuntime) setThinkingLevel(ctx context.Context, level string) (string, error) {
	level, err := r.s.SetEffort(ctx, level)
	if err != nil {
		return "", claudeRPCError(err)
	}
	r.events.append(ThinkingLevelChangedEvent{Level: level})
	return level, nil
}

// compact sends /compact; its events come from the CLI's status lines.
func (r claudeRuntime) compact(ctx context.Context, instructions string) (CompactionResult, error) {
	result, err := r.s.Compact(ctx, instructions)
	if err != nil {
		return CompactionResult{}, claudeRPCError(err)
	}
	return toCompactionResult(result), nil
}

func (r claudeRuntime) snapshot(id string) SessionSnapshot {
	state := r.s.State()
	snapshot := SessionSnapshot{
		Protocol: AgentSessionProtocol, SessionID: id, Agent: AgentClaude, CWD: state.CWD,
		ThinkingLevel: state.Effort, IsStreaming: state.IsStreaming, PermissionMode: state.PermissionMode,
		Queue:       PromptQueue{Steering: []string{}, FollowUp: []string{}},
		Unsupported: claudeUnsupported,
	}
	if current, ok := r.s.CurrentModel(); ok {
		info := toClaudeModelInfo(current)
		snapshot.Model = &info
	} else if state.Model != "" {
		snapshot.Model = &ModelInfo{Provider: claudestream.Provider, ID: state.Model, Name: state.Model}
	}
	for _, model := range r.s.Models() {
		snapshot.Models = append(snapshot.Models, toClaudeModelInfo(model))
	}
	for _, command := range r.s.Commands() {
		snapshot.Commands = append(snapshot.Commands, SessionCommand{
			Name: command.Name, Description: command.Description,
			ArgumentHint: command.ArgumentHint, Builtin: command.Builtin,
		})
	}
	for _, agent := range r.s.Agents() {
		subagent := SessionSubagent{Name: agent.Name, Description: agent.Description}
		snapshot.Subagents = append(snapshot.Subagents, subagent)
	}
	return snapshot
}

func toClaudeModelInfo(model claudestream.Model) ModelInfo {
	return ModelInfo{
		Provider: claudestream.Provider, ID: model.Value, Name: model.Name, ContextWindow: model.ContextWindow,
		Reasoning: len(model.EffortLevels) > 0, SupportsImages: true, ThinkingLevels: model.EffortLevels,
		Description: model.Description,
	}
}

// claudeControlError maps a refused control call; claudeRPCError maps the rest.
func claudeControlError(err error) (error, bool) {
	switch {
	case errors.Is(err, claudestream.ErrUnknownModel):
		return NewAgentSessionError(rpc.CodeNotFound, ReasonModelNotFound, err.Error()), true
	case errors.Is(err, claudestream.ErrUnsupportedEffort), errors.Is(err, claudestream.ErrBusy):
		return invalidParams(err.Error()), true
	}
	return nil, false
}
