package service

import (
	"strings"

	"yishan/apps/cli/internal/tokenusage"
	"yishan/apps/cli/internal/tokenusage/pricing"
	"yishan/apps/cli/internal/tokenusage/scanner"
	"yishan/apps/cli/internal/workspace"
	"yishan/apps/cli/internal/workspace/instance"
)

// worktreeRefsFromRegistry derives the scan's worktree refs from the open
// workspace instances. Unattributed project ids become "unknown".
func worktreeRefsFromRegistry(workspaces []workspace.Workspace) []tokenusage.WorktreeRef {
	refs := make([]tokenusage.WorktreeRef, 0, len(workspaces))
	for _, ws := range workspaces {
		projectID := ws.ProjectID
		if strings.TrimSpace(projectID) == "" {
			projectID = "unknown"
		}
		refs = append(refs, tokenusage.WorktreeRef{
			ProjectID:     projectID,
			WorkspaceID:   ws.ID,
			WorkspacePath: ws.Path,
		})
	}
	return refs
}

// buildScanInput assembles the scanner input for one agent scan: the registry
// worktree refs, the scan window, and the pricing catalog.
func buildScanInput(
	registry *instance.Registry,
	runID string,
	scanSinceUnixMilli int64,
	ingestedAt int64,
	sessionRoot string,
	catalog pricing.Catalog,
) scanner.ScanInput {
	return scanner.ScanInput{
		RunID:              runID,
		IngestedAt:         ingestedAt,
		ScanSinceUnixMilli: scanSinceUnixMilli,
		Worktrees:          worktreeRefsFromRegistry(registry.List()),
		SessionRoot:        sessionRoot,
		Catalog:            catalog,
	}
}
