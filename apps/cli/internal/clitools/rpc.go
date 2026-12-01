package clitools

import (
	"context"
	"strings"

	clidetector "yishan/apps/cli/internal/agent/catalog/detect"
	"yishan/apps/cli/internal/rpc"
)

// CLIToolMutationResult contains the refreshed status after installation changes.
type CLIToolMutationResult struct {
	OK     bool               `json:"ok"`
	Status clidetector.Status `json:"status"`
}

// Register binds the CLI tool detection and installation RPCs.
func Register(router *rpc.Router) {
	rpc.RegisterOptionalParams(router, rpc.MethodCLIToolListStatuses,
		func(_ context.Context, req rpc.SystemRefreshParams) ([]clidetector.Status, error) {
			return listCLIToolDetectionStatusesWithRefresh(req.Refresh), nil
		})
	rpc.Register(router, rpc.MethodCLIToolInstall, installRPC)
	rpc.Register(router, rpc.MethodCLIToolUninstall, uninstallRPC)
}

func installRPC(ctx context.Context, req rpc.SystemCLIToolInstallParams) (CLIToolMutationResult, error) {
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

func uninstallRPC(ctx context.Context, req rpc.SystemCLIToolUninstallParams) (CLIToolMutationResult, error) {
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
