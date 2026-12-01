package clitools

import (
	"context"
	"strings"

	clidetector "yishan/apps/cli/internal/clitools/detect"
	"yishan/apps/cli/internal/rpc"
)

// MutationResult contains the refreshed status after installation changes.
type MutationResult struct {
	OK     bool               `json:"ok"`
	Status clidetector.Status `json:"status"`
}

// Register binds the CLI tool detection and installation RPCs.
func Register(router *rpc.Router) {
	rpc.RegisterOptionalParams(router, rpc.MethodCLIToolListStatuses,
		func(_ context.Context, req rpc.SystemRefreshParams) ([]clidetector.Status, error) {
			return listStatuses(req.Refresh), nil
		})
	rpc.Register(router, rpc.MethodCLIToolInstall, installRPC)
	rpc.Register(router, rpc.MethodCLIToolUninstall, uninstallRPC)
}

func installRPC(ctx context.Context, req rpc.SystemCLIToolInstallParams) (MutationResult, error) {
	toolID := strings.TrimSpace(req.ToolID)
	if toolID == "" {
		return MutationResult{}, rpc.NewRPCError(rpc.CodeInvalidParams, "toolId is required")
	}
	status, err := install(ctx, toolID)
	if err != nil {
		return MutationResult{}, err
	}
	return MutationResult{OK: true, Status: status}, nil
}

func uninstallRPC(ctx context.Context, req rpc.SystemCLIToolUninstallParams) (MutationResult, error) {
	toolID := strings.TrimSpace(req.ToolID)
	if toolID == "" {
		return MutationResult{}, rpc.NewRPCError(rpc.CodeInvalidParams, "toolId is required")
	}
	status, err := uninstall(ctx, toolID)
	if err != nil {
		return MutationResult{}, err
	}
	return MutationResult{OK: true, Status: status}, nil
}
