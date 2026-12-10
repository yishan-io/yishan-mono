package clitools

import (
	"cmp"
	"context"
	"fmt"
	"slices"
	"sync"

	clidetector "yishan/apps/cli/internal/clitools/detect"
	clitoolinstall "yishan/apps/cli/internal/clitools/install"
	"yishan/apps/cli/internal/rpc"
)

const (
	CategoryAgent       = "agent"
	CategoryIntegration = "integration"
	CategoryManaged     = "managed"
)

// detectors lists the detectors whose statuses are merged for the status RPC.
var detectors = []func(ctx context.Context, forceRefresh bool) []clidetector.Status{
	detectAgents,
	detectGit,
	detectGitHub,
	detectYishan,
}

// toolInstallers maps a tool ID to the installer that manages it. The agent
// CLIs, Pi among them, are only detected: the user installs them.
var toolInstallers = map[string]clitoolinstall.Installer{
	clitoolinstall.YishanToolID: clitoolinstall.YishanInstaller{},
}

var statusAfterInstall = findStatus

// listStatuses runs every detector concurrently and returns the
// merged statuses ordered by category, then tool ID.
func listStatuses(ctx context.Context, forceRefresh bool) []clidetector.Status {
	results := make([][]clidetector.Status, len(detectors))
	var waitGroup sync.WaitGroup
	for index, detect := range detectors {
		waitGroup.Go(func() { results[index] = detect(ctx, forceRefresh) })
	}
	waitGroup.Wait()

	statuses := slices.Concat(results...)
	slices.SortFunc(statuses, func(left, right clidetector.Status) int {
		return cmp.Or(cmp.Compare(left.Category, right.Category), cmp.Compare(left.ToolID, right.ToolID))
	})
	return statuses
}

func detectAgents(_ context.Context, forceRefresh bool) []clidetector.Status {
	statuses := clidetector.Agents(forceRefresh)
	results := make([]clidetector.Status, 0, len(statuses))
	for _, status := range statuses {
		detail := "Not detected"
		if status.Detected {
			detail = "Detected"
			if status.Version != "" {
				detail = "Detected version " + status.Version
			}
		}

		results = append(results, clidetector.Status{
			ToolID:         status.AgentKind,
			Category:       CategoryAgent,
			Label:          status.AgentKind,
			Installed:      status.Detected,
			Version:        status.Version,
			StatusDetail:   detail,
			SupportsToggle: true,
		})
	}
	return results
}

func detectGitHub(_ context.Context, forceRefresh bool) []clidetector.Status {
	githubStatus := clidetector.GitHub(forceRefresh)
	authenticated := githubStatus.LoggedIn
	return []clidetector.Status{{
		ToolID:         "github",
		Category:       CategoryIntegration,
		Label:          "GitHub",
		Installed:      githubStatus.Installed,
		Version:        githubStatus.Version,
		Authenticated:  &authenticated,
		Account:        githubStatus.Username,
		StatusDetail:   githubStatus.StatusDetail,
		SupportsToggle: false,
	}}
}

// detectGit reports whether a working git is installed. Git is always detected afresh, so forceRefresh is unused.
func detectGit(ctx context.Context, _ bool) []clidetector.Status {
	gitStatus := clidetector.Git(ctx)
	return []clidetector.Status{{
		ToolID:       "git",
		Category:     CategoryIntegration,
		Label:        "Git",
		Installed:    gitStatus.Installed,
		Version:      gitStatus.Version,
		StatusDetail: gitStatus.StatusDetail,
	}}
}

// detectYishan reports the managed yishan CLI availability on this node.
func detectYishan(_ context.Context, _ bool) []clidetector.Status {
	status := clitoolinstall.CurrentYishan()
	statusDetail := "Not detected"
	if status.IsAvailableInPath {
		statusDetail = "Detected"
	}
	return []clidetector.Status{{
		ToolID:         clitoolinstall.YishanToolID,
		Category:       CategoryManaged,
		Label:          "Yishan",
		Installed:      status.IsAvailableInPath,
		StatusDetail:   statusDetail,
		ResolvedPath:   status.ResolvedPath,
		ManagedInstall: status.IsManagedInstall,
	}}
}

// install installs one registered CLI tool and returns its fresh status.
func install(ctx context.Context, toolID string) (clidetector.Status, error) {
	installer, ok := toolInstallers[toolID]
	if !ok {
		return clidetector.Status{}, rpc.NewError(rpc.CodeInvalidParams, fmt.Sprintf("unknown CLI tool: %s", toolID))
	}
	if err := installer.Install(ctx); err != nil {
		return clidetector.Status{}, err
	}
	return statusAfterInstall(ctx, toolID)
}

// uninstall uninstalls one registered CLI tool and returns its fresh status.
func uninstall(ctx context.Context, toolID string) (clidetector.Status, error) {
	installer, ok := toolInstallers[toolID]
	if !ok {
		return clidetector.Status{}, rpc.NewError(rpc.CodeInvalidParams, fmt.Sprintf("unknown CLI tool: %s", toolID))
	}
	if !installer.SupportsUninstall() {
		return clidetector.Status{}, rpc.NewError(
			rpc.CodeInvalidParams,
			fmt.Sprintf("uninstall is not supported for %s", toolID),
		)
	}
	if err := installer.Uninstall(ctx); err != nil {
		return clidetector.Status{}, err
	}
	return findStatus(ctx, toolID)
}

// findStatus returns one tool's status with a force-refreshed detection.
func findStatus(ctx context.Context, toolID string) (clidetector.Status, error) {
	for _, status := range listStatuses(ctx, true) {
		if status.ToolID == toolID {
			return status, nil
		}
	}
	return clidetector.Status{}, rpc.NewError(rpc.CodeNotFound, fmt.Sprintf("CLI tool %s not found", toolID))
}
