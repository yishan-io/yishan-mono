package service

import (
	"context"

	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"

	"github.com/rs/zerolog/log"
)

// GetWorkspace returns an open workspace or the RPC not-found error.
func (s *Service) GetWorkspace(workspaceID string) (workspace.Workspace, error) {
	ws, ok := s.deps.Registry.Get(workspaceID)
	if !ok {
		return workspace.Workspace{}, notFound()
	}
	return ws, nil
}

func notFound() error {
	return rpc.NewError(rpc.CodeNotFound, "workspace not found")
}

// isGitProject reports whether projectID names a git project. A project that
// cannot be read counts as git, the behavior every workspace had before
// folder projects.
func (s *Service) isGitProject(ctx context.Context, projectID string) bool {
	if s.deps.Project == nil || projectID == "" {
		return true
	}
	owner, found, err := s.deps.Project(ctx, projectID)
	if err != nil {
		log.Warn().Err(err).Str("projectId", projectID).Msg("failed to read a workspace's project")
		return true
	}
	return !found || owner.IsGit()
}
