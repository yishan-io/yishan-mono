package workspace

import (
	"context"

	"github.com/spf13/cobra"

	"yishan/apps/cli/cmd/cmdutil"
	"yishan/apps/cli/internal/workspace/daemonrpc"
)

// loadLocalProjectWorkspaces reads this machine's projects and workspaces
// from the running daemon.
func loadLocalProjectWorkspaces(ctx context.Context) ([]daemonrpc.ProjectWorkspaces, error) {
	client, err := cmdutil.ResolveDaemonClient()
	if err != nil {
		return nil, err
	}
	return daemonrpc.ListProjectWorkspaces(ctx, client)
}

// findLocalWorkspace looks up one workspace of a project on the running daemon.
func findLocalWorkspace(ctx context.Context, projectID, workspaceID string) (daemonrpc.LocalWorkspace, error) {
	client, err := cmdutil.ResolveDaemonClient()
	if err != nil {
		return daemonrpc.LocalWorkspace{}, err
	}
	return daemonrpc.FindWorkspace(ctx, client, projectID, workspaceID)
}

func workspaceRefFlags(cmd *cobra.Command) (string, string, error) {
	projectID, err := cmdutil.FlagString(cmd, "project-id")
	if err != nil {
		return "", "", err
	}
	workspaceID, err := cmdutil.FlagString(cmd, "workspace-id")
	return projectID, workspaceID, err
}
