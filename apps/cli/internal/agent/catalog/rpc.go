package catalog

import (
	"context"

	"yishan/apps/cli/internal/rpc"
)

// Register binds the model catalog RPC.
func (s *Service) Register(router *rpc.Router) {
	rpc.Register(router, rpc.MethodAgentListModels, s.listModelsRPC)
}

func (s *Service) listModelsRPC(_ context.Context, req rpc.SystemAgentListModelsParams) (AgentModelList, error) {
	agentKind := req.AgentKind
	if agentKind == "" {
		return AgentModelList{}, rpc.NewError(rpc.CodeInvalidParams, "agentKind is required")
	}
	models, err := s.ListModels(agentKind, req.ForceRefresh)
	if err != nil {
		return AgentModelList{}, err
	}
	return *models, nil
}
