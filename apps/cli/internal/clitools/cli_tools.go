package clitools

import (
	"cmp"
	"context"
	"fmt"
	"slices"
	"sync"

	clidetector "yishan/apps/cli/internal/agent/catalog/detect"
	clitoolinstall "yishan/apps/cli/internal/agent/catalog/install"
	agentkind "yishan/apps/cli/internal/agent/kind"
	"yishan/apps/cli/internal/agent/pi/home"
	"yishan/apps/cli/internal/rpc"
)

const (
	CLIToolCategoryAgent       = "agent"
	CLIToolCategoryIntegration = "integration"
	CLIToolCategoryManaged     = "managed"
)

// cliToolDetectors lists the detectors whose statuses are merged for the status RPC.
var cliToolDetectors = []func(forceRefresh bool) []clidetector.Status{
	detectAgentCLITools,
	detectGitHubCLITool,
	detectYishanCLITool,
}

// cliToolInstallers maps a tool ID to the installer that manages it.
var cliToolInstallers = map[string]clitoolinstall.Installer{
	clitoolinstall.PiToolID:     clitoolinstall.PiInstaller{},
	clitoolinstall.YishanToolID: clitoolinstall.YishanInstaller{},
}

var ensureDefaultPiExtensionSetup = home.EnsureDefaultPiExtensionSetupContext
var findCLIToolStatusAfterInstall = findCLIToolStatus

// listCLIToolDetectionStatusesWithRefresh runs every detector concurrently and returns the
// merged statuses ordered by category, then tool ID.
func listCLIToolDetectionStatusesWithRefresh(forceRefresh bool) []clidetector.Status {
	results := make([][]clidetector.Status, len(cliToolDetectors))
	var waitGroup sync.WaitGroup
	for index, detect := range cliToolDetectors {
		waitGroup.Go(func() { results[index] = detect(forceRefresh) })
	}
	waitGroup.Wait()

	statuses := slices.Concat(results...)
	slices.SortFunc(statuses, func(left, right clidetector.Status) int {
		return cmp.Or(cmp.Compare(left.Category, right.Category), cmp.Compare(left.ToolID, right.ToolID))
	})
	return statuses
}

func detectAgentCLITools(forceRefresh bool) []clidetector.Status {
	statuses := clidetector.ListAgentCLIDetectionStatusesWithRefresh(forceRefresh)
	results := make([]clidetector.Status, 0, len(statuses))
	for _, status := range statuses {
		detail := "Not detected"
		if status.Detected {
			detail = "Detected"
			if status.Version != "" {
				detail = "Detected version " + status.Version
			}
		}

		entry := clidetector.Status{
			ToolID:         status.AgentKind,
			Category:       CLIToolCategoryAgent,
			Label:          status.AgentKind,
			Installed:      status.Detected,
			Version:        status.Version,
			StatusDetail:   detail,
			SupportsToggle: true,
		}
		if status.AgentKind == agentkind.Pi {
			entry.LatestVersion = clitoolinstall.PiLatestVersion(context.Background())
		}
		results = append(results, entry)
	}
	return results
}

func detectGitHubCLITool(forceRefresh bool) []clidetector.Status {
	githubStatus := clidetector.CheckGitHubConnectionStatusRaw(forceRefresh)
	authenticated := githubStatus.LoggedIn
	return []clidetector.Status{{
		ToolID:         "github",
		Category:       CLIToolCategoryIntegration,
		Label:          "GitHub",
		Installed:      githubStatus.Installed,
		Version:        githubStatus.Version,
		Authenticated:  &authenticated,
		Account:        githubStatus.Username,
		StatusDetail:   githubStatus.StatusDetail,
		SupportsToggle: false,
	}}
}

// detectYishanCLITool reports the managed yishan CLI availability on this node.
func detectYishanCLITool(_ bool) []clidetector.Status {
	status := clitoolinstall.CurrentYishanInstallStatus()
	statusDetail := "Not detected"
	if status.IsAvailableInPath {
		statusDetail = "Detected"
	}
	return []clidetector.Status{{
		ToolID:         clitoolinstall.YishanToolID,
		Category:       CLIToolCategoryManaged,
		Label:          "Yishan",
		Installed:      status.IsAvailableInPath,
		StatusDetail:   statusDetail,
		ResolvedPath:   status.ResolvedPath,
		ManagedInstall: status.IsManagedInstall,
	}}
}

// installCLITool installs one registered CLI tool and returns its fresh status.
func installCLITool(ctx context.Context, toolID string) (clidetector.Status, error) {
	installer, ok := cliToolInstallers[toolID]
	if !ok {
		return clidetector.Status{}, rpc.NewRPCError(rpc.CodeInvalidParams, fmt.Sprintf("unknown CLI tool: %s", toolID))
	}
	if err := installer.Install(ctx); err != nil {
		return clidetector.Status{}, err
	}
	if toolID == clitoolinstall.PiToolID {
		if err := ensureDefaultPiExtensionSetup(ctx); err != nil {
			return clidetector.Status{}, fmt.Errorf("set up default Pi extensions: %w", err)
		}
	}
	return findCLIToolStatusAfterInstall(toolID)
}

// uninstallCLITool uninstalls one registered CLI tool and returns its fresh status.
func uninstallCLITool(ctx context.Context, toolID string) (clidetector.Status, error) {
	installer, ok := cliToolInstallers[toolID]
	if !ok {
		return clidetector.Status{}, rpc.NewRPCError(rpc.CodeInvalidParams, fmt.Sprintf("unknown CLI tool: %s", toolID))
	}
	if !installer.SupportsUninstall() {
		return clidetector.Status{}, rpc.NewRPCError(
			rpc.CodeInvalidParams,
			fmt.Sprintf("uninstall is not supported for %s", toolID),
		)
	}
	if err := installer.Uninstall(ctx); err != nil {
		return clidetector.Status{}, err
	}
	return findCLIToolStatus(toolID)
}

// findCLIToolStatus returns one tool's status with a force-refreshed detection.
func findCLIToolStatus(toolID string) (clidetector.Status, error) {
	for _, status := range listCLIToolDetectionStatusesWithRefresh(true) {
		if status.ToolID == toolID {
			return status, nil
		}
	}
	return clidetector.Status{}, rpc.NewRPCError(rpc.CodeNotFound, fmt.Sprintf("CLI tool %s not found", toolID))
}
