package agentsession

import (
	"cmp"
	"context"
	"slices"
	"strings"

	"yishan/apps/cli/internal/rpc"
)

// Capabilities reports the protocol versions the daemon speaks.
func (s *Service) Capabilities(context.Context) (rpc.AgentSessionCapabilities, error) {
	return rpc.AgentSessionCapabilities{Protocol: rpc.AgentSessionProtocol, MinProtocol: rpc.AgentSessionMinProtocol}, nil
}

// ListSessions returns a cwd's stored sessions, most recent first.
func (s *Service) ListSessions(_ context.Context, req rpc.AgentSessionListSessionsParams) (rpc.AgentSessionListSessionsResult, error) {
	if strings.TrimSpace(req.CWD) == "" {
		return rpc.AgentSessionListSessionsResult{}, invalidParams("cwd is required")
	}
	summaries, err := s.deps.Agent.ListSessions(req.CWD)
	if err != nil {
		return rpc.AgentSessionListSessionsResult{}, toRPCError(err)
	}
	out := make([]rpc.AgentSessionSummary, 0, len(summaries))
	for _, summary := range summaries {
		out = append(out, toSummary(summary))
	}
	return rpc.AgentSessionListSessionsResult{Sessions: out}, nil
}

// ListActive returns the open sessions, ordered by id.
func (s *Service) ListActive(context.Context) (rpc.AgentSessionListActiveResult, error) {
	open := s.snapshotAll()
	out := make([]rpc.AgentSessionActive, 0, len(open))
	for id, entry := range open {
		out = append(out, rpc.AgentSessionActive{SessionID: id, TabID: entry.tabID, WorkspaceID: entry.workspaceID, CWD: entry.cwd})
	}
	slices.SortFunc(out, func(a, b rpc.AgentSessionActive) int { return cmp.Compare(a.SessionID, b.SessionID) })
	return rpc.AgentSessionListActiveResult{Sessions: out}, nil
}

// ListModels returns the models whose provider has credentials.
func (s *Service) ListModels(ctx context.Context) (rpc.AgentSessionListModelsResult, error) {
	models, err := s.deps.Agent.Providers().Models(ctx)
	if err != nil {
		return rpc.AgentSessionListModelsResult{}, toRPCError(err)
	}
	out := make([]rpc.ModelInfo, 0, len(models))
	for _, model := range models {
		out = append(out, toModelInfo(model))
	}
	return rpc.AgentSessionListModelsResult{Models: out}, nil
}

// ListProviders returns every known provider, configured ones first.
func (s *Service) ListProviders(ctx context.Context) (rpc.AgentSessionListProvidersResult, error) {
	providers, err := s.deps.Agent.Providers().List(ctx)
	if err != nil {
		return rpc.AgentSessionListProvidersResult{}, toRPCError(err)
	}
	out := make([]rpc.AgentProviderInfo, 0, len(providers))
	for _, provider := range providers {
		out = append(out, toProvider(provider))
	}
	return rpc.AgentSessionListProvidersResult{Providers: out}, nil
}

// SaveAPIKey stores a provider's API key.
func (s *Service) SaveAPIKey(ctx context.Context, req rpc.AgentSessionSaveAPIKeyParams) (rpc.AgentSessionEmptyResult, error) {
	return rpc.AgentSessionEmptyResult{}, toRPCError(s.deps.Agent.Providers().SaveAPIKey(ctx, req.Provider, req.Key, req.Env))
}

// RemoveProvider deletes a provider's stored credential.
func (s *Service) RemoveProvider(ctx context.Context, req rpc.AgentSessionRemoveProviderParams) (rpc.AgentSessionEmptyResult, error) {
	if strings.TrimSpace(req.Provider) == "" {
		return rpc.AgentSessionEmptyResult{}, invalidParams("provider is required")
	}
	return rpc.AgentSessionEmptyResult{}, toRPCError(s.deps.Agent.Providers().Remove(ctx, req.Provider))
}

// ListSkills lists the skills a session in req.CWD loads.
func (s *Service) ListSkills(ctx context.Context, req rpc.AgentSessionListSkillsParams) (rpc.AgentSessionListSkillsResult, error) {
	if strings.TrimSpace(req.CWD) == "" {
		return rpc.AgentSessionListSkillsResult{}, invalidParams("cwd is required")
	}
	skills, err := s.deps.Agent.Skills(ctx, req.CWD)
	if err != nil {
		return rpc.AgentSessionListSkillsResult{}, toRPCError(err)
	}
	out := make([]rpc.AgentSkillInfo, 0, len(skills))
	for _, skill := range skills {
		out = append(out, rpc.AgentSkillInfo{Name: skill.Name, Description: skill.Description, Path: skill.Path,
			Scope: string(skill.Scope), ModelInvocable: skill.ModelInvocable})
	}
	return rpc.AgentSessionListSkillsResult{Skills: out}, nil
}
