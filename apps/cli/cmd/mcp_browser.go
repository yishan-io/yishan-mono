package cmd

import (
	"context"
	"os"
	"strings"

	"yishan/apps/cli/internal/daemonclient"
)

const workspaceIDEnvKey = "YISHAN_WORKSPACE_ID"

// browserWorkspaceID is the workspace whose browser tabs the session uses: the
// YISHAN_WORKSPACE_ID of a Yishan terminal, otherwise the workspace that holds
// the working directory (the innermost), otherwise none.
func browserWorkspaceID(workspaces []daemonWorkspace, cwd string) string {
	if workspaceID := strings.TrimSpace(os.Getenv(workspaceIDEnvKey)); workspaceID != "" {
		return workspaceID
	}
	best := daemonWorkspace{}
	for _, ws := range workspaces {
		if ws.Path != "" && isWithin(cwd, ws.Path) && len(ws.Path) > len(best.Path) {
			best = ws
		}
	}
	return best.ID
}

// currentBrowserWorkspaceID resolves browserWorkspaceID against the daemon's
// workspaces. A failure leaves no workspace.
func currentBrowserWorkspaceID(client *daemonclient.PersistentClient) string {
	var workspaces []daemonWorkspace
	if os.Getenv(workspaceIDEnvKey) == "" {
		_ = client.CallContext(context.Background(), "list", nil, &workspaces)
	}
	cwd, _ := os.Getwd()
	return browserWorkspaceID(workspaces, cwd)
}
