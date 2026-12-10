package service

import (
	"context"
	"errors"
	"strings"

	"yishan/apps/cli/internal/nativeagent/delegation"
	"yishan/apps/cli/internal/nativeagent/role"
	"yishan/apps/cli/internal/rpc"
)

// StartSubagent runs a subagent the user asked for (/agent) in the
// background; its result comes back to the parent like any background run.
func (s *Service) StartSubagent(
	_ context.Context, req AgentSessionStartSubagentParams,
) (AgentSessionStartSubagentResult, error) {
	if strings.TrimSpace(req.Role) == "" || strings.TrimSpace(req.Prompt) == "" {
		return AgentSessionStartSubagentResult{}, invalidParams("role and prompt are required")
	}
	parent, err := s.lookup(req.SessionID)
	if err != nil {
		return AgentSessionStartSubagentResult{}, err
	}
	if parent.child != nil {
		return AgentSessionStartSubagentResult{}, invalidParams("a subagent does not start subagents")
	}
	if err := requireYs(parent, MethodAgentSessionStartSubagent); err != nil {
		return AgentSessionStartSubagentResult{}, err
	}
	handle, err := s.runner.StartBackground(parent.session, req.Role, req.Prompt)
	if err != nil {
		return AgentSessionStartSubagentResult{}, toSubagentError(err)
	}
	return AgentSessionStartSubagentResult{RunID: handle.RunID(), ChildSessionID: handle.ChildSessionID()}, nil
}

// ContinueSubagent gives the subagent of one of the parent's finished runs a
// follow-up task (the desktop's "add a task"), as a new run in the
// background.
func (s *Service) ContinueSubagent(
	_ context.Context, req AgentSessionContinueSubagentParams,
) (AgentSessionStartSubagentResult, error) {
	if strings.TrimSpace(req.RunID) == "" || strings.TrimSpace(req.Prompt) == "" {
		return AgentSessionStartSubagentResult{}, invalidParams("runId and prompt are required")
	}
	parent, err := s.lookup(req.SessionID)
	if err != nil {
		return AgentSessionStartSubagentResult{}, err
	}
	if parent.child != nil {
		return AgentSessionStartSubagentResult{}, invalidParams("a subagent does not start subagents")
	}
	if err := requireYs(parent, MethodAgentSessionContinueSubagent); err != nil {
		return AgentSessionStartSubagentResult{}, err
	}
	handle, err := s.runner.ContinueBackground(parent.session, req.RunID, req.Prompt)
	if err != nil {
		return AgentSessionStartSubagentResult{}, toSubagentError(err)
	}
	return AgentSessionStartSubagentResult{RunID: handle.RunID(), ChildSessionID: handle.ChildSessionID()}, nil
}

// StopSubagent stops a run and reports how it ended.
func (s *Service) StopSubagent(
	_ context.Context, req AgentSessionStopSubagentParams,
) (AgentSessionStopSubagentResult, error) {
	result, err := s.runner.Stop(req.RunID, delegation.CauseUser)
	if err != nil {
		return AgentSessionStopSubagentResult{}, toSubagentError(err)
	}
	return toStopSubagentResult(result), nil
}

// stopChild stops a subagent's session: one at work by stopping its run, with
// which it closes; one opened for reading at once.
func (s *Service) stopChild(id string, open *openSession) (AgentSessionStopResult, error) {
	result, err := s.runner.Stop(open.child.runID, delegation.CauseUser)
	if errors.Is(err, delegation.ErrRunNotFound) {
		stopped := open.session.Stop()
		s.untrack(id, open)
		open.close("stopped")
		return AgentSessionStopResult{Forced: stopped.Forced}, nil
	}
	if err != nil {
		return AgentSessionStopResult{}, toSubagentError(err)
	}
	return AgentSessionStopResult{Forced: result.Forced}, nil
}

// ListRoles lists the subagent roles and the user role files that could not
// be read.
func (s *Service) ListRoles(context.Context) (AgentSessionListRolesResult, error) {
	listing, err := s.deps.Agent.Roles().List()
	if err != nil {
		return AgentSessionListRolesResult{}, toRPCError(err)
	}
	out := AgentSessionListRolesResult{
		Roles:    make([]AgentRoleInfo, 0, len(listing.Roles)),
		Problems: make([]AgentRoleProblem, 0, len(listing.Problems)),
	}
	for _, found := range listing.Roles {
		out.Roles = append(out.Roles, toRoleInfo(found))
	}
	for _, problem := range listing.Problems {
		out.Problems = append(out.Problems, AgentRoleProblem{
			Path: problem.Path, Field: problem.Field, Reason: problem.Reason,
		})
	}
	return out, nil
}

// subagentRuns lists a parent's runs from its records.
func (s *Service) subagentRuns(ctx context.Context, open *openSession) ([]SubagentRun, error) {
	runs, err := delegation.Runs(ctx, open.session, s.runner.Running)
	if err != nil {
		return nil, err
	}
	out := make([]SubagentRun, 0, len(runs))
	for _, run := range runs {
		wire := SubagentRun{
			RunID: run.RunID, ChildSessionID: run.ChildSessionID, Role: run.Role, Prompt: run.Prompt,
			Background: run.Background, ToolCallID: run.ToolCallID, Status: string(run.Status),
			Cause: string(run.Cause), Summary: run.Summary, Usage: toWireRunUsage(run.Usage),
			StartedAt: run.StartedAt.UnixMilli(),
		}
		if !run.FinishedAt.IsZero() {
			wire.FinishedAt = run.FinishedAt.UnixMilli()
		}
		out = append(out, wire)
	}
	return out, nil
}

func toRoleInfo(found role.Role) AgentRoleInfo {
	return AgentRoleInfo{
		Name: found.Name, Description: found.Description, Access: string(found.EffectiveAccess()),
		Source: string(found.Source), Tools: found.Tools, Model: found.Model, Thinking: found.Thinking,
		Disabled: found.Disabled, Path: found.Path, Overrides: found.Overrides, Warnings: roleWarnings(found),
	}
}

func toStopSubagentResult(result delegation.Result) AgentSessionStopSubagentResult {
	return AgentSessionStopSubagentResult{
		Status: string(result.Status), Cause: string(result.Cause), Forced: result.Forced,
	}
}

// toSubagentError maps the runner's refusals to protocol errors.
func toSubagentError(err error) error {
	var invalid *role.InvalidError
	switch {
	case errors.Is(err, delegation.ErrRunNotFound):
		return NewAgentSessionError(rpc.CodeNotFound, ReasonSubagentNotFound, err.Error())
	case errors.Is(err, role.ErrNotFound), errors.Is(err, role.ErrDisabled),
		errors.Is(err, delegation.ErrForkUnsupported), errors.Is(err, delegation.ErrChildBusy),
		errors.Is(err, delegation.ErrRoleMismatch), errors.As(err, &invalid):
		return invalidParams(err.Error())
	}
	return toRPCError(err)
}
