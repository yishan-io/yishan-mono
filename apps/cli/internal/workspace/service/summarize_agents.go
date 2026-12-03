package service

import (
	"context"

	workspacestore "yishan/apps/cli/internal/workspace/store"

	"github.com/rs/zerolog/log"
)

// summarizeClosingAgents summarizes the agents used in a closing workspace once
// across all cleanup attempts.
func (s *Service) summarizeClosingAgents(ctx context.Context, item workspacestore.PendingCleanup) error {
	if item.AgentSummaryDone || s.deps.CleanupStore == nil {
		return nil
	}
	claimed, err := s.deps.CleanupStore.ClaimAgentSummary(item.WorkspaceID)
	if err != nil || !claimed {
		return err
	}
	s.summarizeUsedAgents(ctx, item.WorkspaceID, item.Path)
	return nil
}

// summarizeUsedAgents reads the project from the record: a retried cleanup has
// no open workspace.
func (s *Service) summarizeUsedAgents(ctx context.Context, workspaceID string, path string) {
	if s.deps.Memory == nil {
		return
	}
	agents := s.getAgentUsage(workspaceID)
	if len(agents) == 0 {
		return
	}
	projectID := s.closingProjectID(ctx, workspaceID)
	log.Info().Strs("agents", agents).Str("workspaceId", workspaceID).Msg("summarizing agents used in workspace")
	for _, agent := range agents {
		s.deps.Memory.SummarizeSession(agent, path, projectID)
	}
}

func (s *Service) closingProjectID(ctx context.Context, workspaceID string) string {
	if s.deps.Registry != nil {
		if ws, isOpen := s.deps.Registry.Get(workspaceID); isOpen {
			return ws.ProjectID
		}
	}
	if s.deps.WorkspaceStore == nil {
		return ""
	}
	record, err := s.deps.WorkspaceStore.Get(ctx, workspaceID)
	if err != nil {
		log.Warn().Err(err).Str("workspaceId", workspaceID).Msg("cannot resolve project for agent summarization")
		return ""
	}
	return record.ProjectID
}
