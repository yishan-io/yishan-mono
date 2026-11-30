package system

import (
	"context"
	"strings"

	contextstore "yishan/apps/cli/internal/desktopcontext"
	"yishan/apps/cli/internal/rpc"
)

func (s *Service) getContextState(context.Context) (contextstore.ContextState, error) {
	return s.deps.ContextStore.GetState(), nil
}

func (s *Service) setCurrentOrg(_ context.Context, req rpc.ContextSetCurrentOrgParams) (rpc.OKResult, error) {
	orgID := strings.TrimSpace(req.OrgID)
	if orgID == "" {
		return rpc.OKResult{}, rpc.NewRPCError(rpc.CodeInvalidParams, "orgId is required")
	}
	if err := s.deps.ContextStore.SetCurrentOrg(orgID); err != nil {
		return rpc.OKResult{}, err
	}
	return rpc.OKResult{OK: true}, nil
}

func (s *Service) setActiveProject(_ context.Context, req rpc.ContextSetActiveProjectParams) (rpc.OKResult, error) {
	s.deps.ContextStore.SetActiveProject(strings.TrimSpace(req.ProjectID))
	return rpc.OKResult{OK: true}, nil
}

func (s *Service) setActiveFile(_ context.Context, req rpc.ContextSetActiveFileParams) (rpc.OKResult, error) {
	s.deps.ContextStore.SetActiveFile(strings.TrimSpace(req.FilePath))
	return rpc.OKResult{OK: true}, nil
}
