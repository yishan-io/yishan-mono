package service

import (
	"cmp"
	"context"
	"slices"
	"strings"
)

// Capabilities reports the protocol versions the daemon speaks.
func (s *Service) Capabilities(context.Context) (AgentSessionCapabilities, error) {
	return AgentSessionCapabilities{Protocol: AgentSessionProtocol, MinProtocol: AgentSessionMinProtocol}, nil
}

// ListSessions returns a cwd's stored sessions, most recent first.
func (s *Service) ListSessions(
	_ context.Context,
	req AgentSessionListSessionsParams,
) (AgentSessionListSessionsResult, error) {
	if strings.TrimSpace(req.CWD) == "" {
		return AgentSessionListSessionsResult{}, invalidParams("cwd is required")
	}
	switch req.Agent {
	case "", AgentYs:
	case AgentClaude:
		return listClaudeSessions(req.CWD)
	default:
		return AgentSessionListSessionsResult{}, invalidParams("unknown agent: " + req.Agent)
	}
	summaries, err := s.deps.Agent.ListSessions(req.CWD)
	if err != nil {
		return AgentSessionListSessionsResult{}, toRPCError(err)
	}
	out := make([]AgentSessionSummary, 0, len(summaries))
	for _, summary := range summaries {
		out = append(out, toSummary(summary))
	}
	return AgentSessionListSessionsResult{Sessions: out}, nil
}

// ListActive returns the open sessions, ordered by id.
func (s *Service) ListActive(context.Context) (AgentSessionListActiveResult, error) {
	open := s.snapshotAll()
	out := make([]AgentSessionActive, 0, len(open))
	for id, entry := range open {
		snapshot := entry.snapshot(id, 0)
		active := AgentSessionActive{
			SessionID: id, Agent: entry.agent(), TabID: entry.tabID, WorkspaceID: entry.workspaceID, CWD: entry.cwd,
			Name: snapshot.Name, Status: activeStatusOf(snapshot), Scheduled: entry.scheduled != notScheduled,
			ReadOnly: entry.readOnly,
		}
		if child := entry.child; child != nil {
			active.ParentSessionID, active.RunID, active.Role = child.parentID, child.runID, child.role
		}
		out = append(out, active)
	}
	slices.SortFunc(out, func(a, b AgentSessionActive) int { return cmp.Compare(a.SessionID, b.SessionID) })
	return AgentSessionListActiveResult{Sessions: out}, nil
}

// ListModels returns the models whose provider has credentials.
func (s *Service) ListModels(ctx context.Context) (AgentSessionListModelsResult, error) {
	models, err := s.deps.Agent.Providers().Models(ctx)
	if err != nil {
		return AgentSessionListModelsResult{}, toRPCError(err)
	}
	out := make([]ModelInfo, 0, len(models))
	for _, model := range models {
		out = append(out, toModelInfo(model))
	}
	return AgentSessionListModelsResult{Models: out}, nil
}

// ListProviders returns every known provider, configured ones first.
func (s *Service) ListProviders(ctx context.Context) (AgentSessionListProvidersResult, error) {
	providers, err := s.deps.Agent.Providers().List(ctx)
	if err != nil {
		return AgentSessionListProvidersResult{}, toRPCError(err)
	}
	out := make([]AgentProviderInfo, 0, len(providers))
	for _, provider := range providers {
		out = append(out, toProvider(provider))
	}
	return AgentSessionListProvidersResult{Providers: out}, nil
}

// SaveAPIKey stores a provider's API key.
func (s *Service) SaveAPIKey(ctx context.Context, req AgentSessionSaveAPIKeyParams) (AgentSessionEmptyResult, error) {
	return AgentSessionEmptyResult{}, toRPCError(
		s.deps.Agent.Providers().SaveAPIKey(ctx, req.Provider, req.Key, req.Env),
	)
}

// RemoveProvider deletes a provider's stored credential.
func (s *Service) RemoveProvider(
	ctx context.Context,
	req AgentSessionRemoveProviderParams,
) (AgentSessionEmptyResult, error) {
	if strings.TrimSpace(req.Provider) == "" {
		return AgentSessionEmptyResult{}, invalidParams("provider is required")
	}
	return AgentSessionEmptyResult{}, toRPCError(s.deps.Agent.Providers().Remove(ctx, req.Provider))
}

// ListSkills lists the skills a session in req.CWD loads.
func (s *Service) ListSkills(
	ctx context.Context,
	req AgentSessionListSkillsParams,
) (AgentSessionListSkillsResult, error) {
	if strings.TrimSpace(req.CWD) == "" {
		return AgentSessionListSkillsResult{}, invalidParams("cwd is required")
	}
	skills, err := s.deps.Agent.Skills(ctx, req.CWD)
	if err != nil {
		return AgentSessionListSkillsResult{}, toRPCError(err)
	}
	out := make([]AgentSkillInfo, 0, len(skills))
	for _, skill := range skills {
		out = append(out, AgentSkillInfo{Name: skill.Name, Description: skill.Description, Path: skill.Path,
			Scope: string(skill.Scope), ModelInvocable: skill.ModelInvocable})
	}
	return AgentSessionListSkillsResult{Skills: out}, nil
}
