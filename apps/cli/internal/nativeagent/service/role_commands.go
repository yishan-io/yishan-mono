package service

import (
	"context"
	"errors"
	"fmt"
	"time"

	"yishan/apps/cli/internal/nativeagent/ext/mcpservers"
	"yishan/apps/cli/internal/nativeagent/role"
	"yishan/apps/cli/internal/rpc"
)

// ListTools lists the tools a role may list, for the role editor.
func (s *Service) ListTools(context.Context) (AgentSessionListToolsResult, error) {
	return AgentSessionListToolsResult{Tools: toolCatalog()}, nil
}

// RoleDetail reads a role's file for editing.
func (s *Service) RoleDetail(_ context.Context, req AgentRoleNameParams) (AgentRoleDefinition, error) {
	definition, err := s.deps.Agent.Roles().Definition(req.Name)
	if err != nil {
		return AgentRoleDefinition{}, toRoleError(err)
	}
	out := AgentRoleDefinition{
		Name: definition.Name, Content: definition.Content, Source: string(definition.Source),
		Overrides: definition.Overrides, HasBuiltin: definition.HasBuiltin,
	}
	parsed, err := role.Parse([]byte(definition.Content))
	if err != nil {
		out.Problem = err.Error()
		return out, nil
	}
	out.Description, out.Model, out.Thinking = parsed.Description, parsed.Model, parsed.Thinking
	out.Access, out.Tools, out.Disabled = string(parsed.Access), parsed.Tools, parsed.Disabled
	out.MaxTurns, out.TimeoutSeconds = parsed.MaxTurns, int(parsed.Timeout/time.Second)
	return out, nil
}

// SaveRole writes the user's file of a role: a new role, an edited one, or
// the user's version of a built-in role. Runs that start later use it.
func (s *Service) SaveRole(_ context.Context, req AgentSessionSaveRoleParams) (AgentSessionSaveRoleResult, error) {
	err := s.deps.Agent.Roles().Save(req.Name, req.Content, req.Create, req.ExpectedOriginalContent)
	if err != nil {
		return AgentSessionSaveRoleResult{}, toRoleError(err)
	}
	return AgentSessionSaveRoleResult{Saved: true}, nil
}

// RemoveRole deletes the user's file of a role: a user role goes away, a
// built-in one the user replaced comes back.
func (s *Service) RemoveRole(_ context.Context, req AgentRoleNameParams) (AgentSessionRemoveRoleResult, error) {
	if err := s.deps.Agent.Roles().Remove(req.Name); err != nil {
		return AgentSessionRemoveRoleResult{}, toRoleError(err)
	}
	return AgentSessionRemoveRoleResult{Removed: true}, nil
}

// toRoleError reports what the user can fix as invalid params.
func toRoleError(err error) error {
	var invalid *role.InvalidError
	switch {
	case errors.Is(err, role.ErrNotFound):
		return NewAgentSessionError(rpc.CodeNotFound, ReasonInvalidParams, err.Error())
	case errors.Is(err, role.ErrInvalidName), errors.Is(err, role.ErrExists), errors.Is(err, role.ErrStale),
		errors.Is(err, role.ErrBuiltin), errors.As(err, &invalid):
		return invalidParams(err.Error())
	}
	return toRPCError(fmt.Errorf("ys roles: %w", err))
}

// roleWarnings are a role's warnings plus the tools it lists that no session
// has. An MCP tool or pattern is not one: only a session that connected the
// server knows its tools.
func roleWarnings(found role.Role) []string {
	warnings := found.Warnings
	for _, tool := range found.UnknownTools(toolNames(toolCatalog())) {
		if mcpservers.IsToolName(tool) {
			continue
		}
		warnings = append(warnings, fmt.Sprintf("unknown tool %q is ignored", tool))
	}
	return warnings
}
