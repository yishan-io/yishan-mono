package system

import (
	"context"
	"strings"

	catalog "yishan/apps/cli/internal/agent/catalog"
	clidetector "yishan/apps/cli/internal/agent/catalog/detect"
	"yishan/apps/cli/internal/rpc"
)

// DaemonPingResult acknowledges that the daemon is reachable.
type DaemonPingResult struct {
	Status string `json:"status"`
}

// FrontendEventsStreamResult acknowledges a connection's event subscription.
type FrontendEventsStreamResult struct {
	Subscribed bool `json:"subscribed"`
}

// CLIToolMutationResult contains the refreshed status after installation changes.
type CLIToolMutationResult struct {
	OK     bool               `json:"ok"`
	Status clidetector.Status `json:"status"`
}

// Register binds system-owned methods and the renderer context methods.
func (s *Service) Register(router *rpc.Router) {
	rpc.RegisterNoParams(router, rpc.MethodDaemonPing, func(context.Context) (DaemonPingResult, error) {
		return DaemonPingResult{Status: "ok"}, nil
	})
	rpc.RegisterConnNoParams(router, rpc.MethodFrontendEventsStream, s.FrontendEventsStream)
	rpc.RegisterOptionalParams(router, rpc.MethodCLIToolListStatuses,
		func(_ context.Context, req rpc.SystemRefreshParams) ([]clidetector.Status, error) {
			return listCLIToolDetectionStatusesWithRefresh(req.Refresh), nil
		})
	rpc.Register(router, rpc.MethodCLIToolInstall, s.CLIToolInstall)
	rpc.Register(router, rpc.MethodCLIToolUninstall, s.CLIToolUninstall)
	rpc.Register(router, rpc.MethodAgentListModels, s.AgentListModels)
	rpc.RegisterNoParams(router, rpc.MethodMemoryGetConfig, s.Config)
	rpc.Register(router, rpc.MethodMemoryUpdateConfig, s.SetConfig)
	rpc.Register(router, rpc.MethodPreferencesGet, s.GetPreference)
	rpc.Register(router, rpc.MethodPreferencesSet, s.SetPreference)
	rpc.RegisterNoParams(router, rpc.MethodContextGetState, s.getContextState)
	rpc.Register(router, rpc.MethodContextSetCurrentOrg, s.setCurrentOrg)
	rpc.Register(router, rpc.MethodContextSetActiveProject, s.setActiveProject)
	rpc.Register(router, rpc.MethodContextSetActiveFile, s.setActiveFile)
}

func (s *Service) FrontendEventsStream(
	ctx context.Context,
	connection *rpc.Connection,
) (FrontendEventsStreamResult, error) {
	subscriptionID, events := s.deps.Events.Subscribe()
	connection.AttachEventStream(events, rpc.MethodFrontendEventsStream, func() {
		s.deps.Events.Unsubscribe(subscriptionID)
	})
	return FrontendEventsStreamResult{Subscribed: true}, nil
}

func (s *Service) CLIToolInstall(
	ctx context.Context,
	req rpc.SystemCLIToolInstallParams,
) (CLIToolMutationResult, error) {
	toolID := strings.TrimSpace(req.ToolID)
	if toolID == "" {
		return CLIToolMutationResult{}, rpc.NewRPCError(rpc.CodeInvalidParams, "toolId is required")
	}
	status, err := installCLITool(ctx, toolID)
	if err != nil {
		return CLIToolMutationResult{}, err
	}
	return CLIToolMutationResult{OK: true, Status: status}, nil
}

func (s *Service) CLIToolUninstall(
	ctx context.Context,
	req rpc.SystemCLIToolUninstallParams,
) (CLIToolMutationResult, error) {
	toolID := strings.TrimSpace(req.ToolID)
	if toolID == "" {
		return CLIToolMutationResult{}, rpc.NewRPCError(rpc.CodeInvalidParams, "toolId is required")
	}
	status, err := uninstallCLITool(ctx, toolID)
	if err != nil {
		return CLIToolMutationResult{}, err
	}
	return CLIToolMutationResult{OK: true, Status: status}, nil
}

func (s *Service) AgentListModels(
	ctx context.Context,
	req rpc.SystemAgentListModelsParams,
) (catalog.AgentModelList, error) {
	agentKind := strings.TrimSpace(req.AgentKind)
	if agentKind == "" {
		return catalog.AgentModelList{}, rpc.NewRPCError(rpc.CodeInvalidParams, "agentKind is required")
	}
	models, err := s.deps.ModelList.ListModels(agentKind, req.ForceRefresh)
	if err != nil {
		return catalog.AgentModelList{}, err
	}
	return *models, nil
}
