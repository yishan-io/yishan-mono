package cmd

import (
	"context"

	"github.com/spf13/cobra"

	"yishan/apps/cli/internal/daemonctl"
	"yishan/apps/cli/internal/workspace/daemonrpc"
)

// loadLocalProjectWorkspaces reads this machine's projects and workspaces
// from the running daemon.
func loadLocalProjectWorkspaces(ctx context.Context) ([]daemonrpc.ProjectWorkspaces, error) {
	client, err := daemonctl.LocateClient()
	if err != nil {
		return nil, err
	}
	return daemonrpc.ListProjectWorkspaces(ctx, client)
}

// findLocalWorkspace looks up one workspace of a project on the running daemon.
func findLocalWorkspace(ctx context.Context, projectID, workspaceID string) (daemonrpc.LocalWorkspace, error) {
	client, err := daemonctl.LocateClient()
	if err != nil {
		return daemonrpc.LocalWorkspace{}, err
	}
	return daemonrpc.FindWorkspace(ctx, client, projectID, workspaceID)
}

func workspaceRefFlags(cmd *cobra.Command) (string, string, error) {
	projectID, err := flagString(cmd, "project-id")
	if err != nil {
		return "", "", err
	}
	workspaceID, err := flagString(cmd, "workspace-id")
	return projectID, workspaceID, err
}
