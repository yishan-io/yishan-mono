package service

import (
	"context"

	"yishan/apps/cli/internal/agent/claudestream"
	"yishan/apps/cli/internal/rpc"
)

// claudeBackgroundCommands lists a Claude session's background commands.
func claudeBackgroundCommands(claude *claudestream.Session) ([]BackgroundCommand, error) {
	commands, err := claude.BackgroundCommands()
	if err != nil {
		return nil, claudeRPCError(err)
	}
	out := make([]BackgroundCommand, 0, len(commands))
	for _, c := range commands {
		out = append(out, BackgroundCommand{
			TaskID: c.ID, ToolCallID: c.ToolCallID, Description: c.Description, Status: c.Status, Summary: c.Summary,
		})
	}
	return out, nil
}

// StopBackgroundCommand stops a shell command a Claude Code session runs in
// the background. Its end comes as a background_command event.
func (s *Service) StopBackgroundCommand(
	ctx context.Context, req AgentSessionStopBackgroundCommandParams,
) (AgentSessionEmptyResult, error) {
	open, err := s.lookup(req.SessionID)
	if err != nil {
		return AgentSessionEmptyResult{}, err
	}
	if open.claude == nil {
		return AgentSessionEmptyResult{}, NewAgentSessionError(rpc.CodeInvalidRequest, ReasonUnsupported,
			MethodAgentSessionStopBackgroundCommand+" is only supported in a Claude Code session")
	}
	if err := open.claude.StopBackgroundCommand(ctx, req.TaskID); err != nil {
		return AgentSessionEmptyResult{}, claudeRPCError(err)
	}
	return AgentSessionEmptyResult{}, nil
}
