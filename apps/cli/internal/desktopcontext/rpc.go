package desktopcontext

import (
	"context"
	"strings"

	"yishan/apps/cli/internal/rpc"
)

// Register binds the desktop context RPCs.
func (s *Store) Register(router *rpc.Router) {
	rpc.RegisterNoParams(router, rpc.MethodContextGetState, s.getContextState)
	rpc.Register(router, rpc.MethodContextSetCurrentOrg, s.setCurrentOrg)
	rpc.Register(router, rpc.MethodContextSetActiveProject, s.setActiveProject)
	rpc.Register(router, rpc.MethodContextSetActiveFile, s.setActiveFile)
}

func (s *Store) getContextState(context.Context) (ContextState, error) {
	return s.GetState(), nil
}

func (s *Store) setCurrentOrg(_ context.Context, req rpc.ContextSetCurrentOrgParams) (rpc.OKResult, error) {
	orgID := strings.TrimSpace(req.OrgID)
	if orgID == "" {
		return rpc.OKResult{}, rpc.NewRPCError(rpc.CodeInvalidParams, "orgId is required")
	}
	if err := s.SetCurrentOrg(orgID); err != nil {
		return rpc.OKResult{}, err
	}
	return rpc.OKResult{OK: true}, nil
}

func (s *Store) setActiveProject(_ context.Context, req rpc.ContextSetActiveProjectParams) (rpc.OKResult, error) {
	s.SetActiveProject(strings.TrimSpace(req.ProjectID))
	return rpc.OKResult{OK: true}, nil
}

func (s *Store) setActiveFile(_ context.Context, req rpc.ContextSetActiveFileParams) (rpc.OKResult, error) {
	s.SetActiveFile(strings.TrimSpace(req.FilePath))
	return rpc.OKResult{OK: true}, nil
}
