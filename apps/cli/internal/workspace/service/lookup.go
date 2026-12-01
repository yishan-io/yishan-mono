package service

import (
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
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
	return rpc.NewRPCError(rpc.CodeNotFound, "workspace not found")
}
