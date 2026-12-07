package cmd

import (
	"context"
	"fmt"
	"os"
	"strings"

	"github.com/spf13/cobra"

	"yishan/apps/cli/cmd/output"
	"yishan/apps/cli/internal/daemonclient"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
)

const tabIDEnvKey = "YISHAN_TAB_ID"

var prWatchCmd = &cobra.Command{
	Use:   "watch <pull-request>",
	Short: "Track a pull request in a workspace",
	Long: `Track a pull request in a workspace: Yishan follows its checks, reviews and state
until it has been merged or closed for three days, or until "yishan pr unwatch".

The pull request is a URL, owner/name#number, or a number in the workspace's repository.
The workspace is --workspace-id, the Yishan terminal's workspace, or the one holding the
current directory.`,
	Example: `  yishan pr watch https://github.com/acme/app/pull/42
  yishan pr watch 42 --source agent`,
	Args: cobra.ExactArgs(1),
	RunE: func(cmd *cobra.Command, args []string) error {
		client, workspaceID, err := prCommandWorkspace(cmd)
		if err != nil {
			return err
		}
		source, err := flagString(cmd, "source")
		if err != nil {
			return err
		}
		sessionID, err := flagString(cmd, "session-id")
		if err != nil {
			return err
		}
		params := rpc.WorkspaceWatchPullRequestParams{
			WorkspaceID: workspaceID, Reference: args[0], Source: source,
			OriginTabID: strings.TrimSpace(os.Getenv(tabIDEnvKey)), OriginSessionID: sessionID,
		}
		var tracked workspace.TrackedPullRequest
		if err := client.Call(cmd.Context(), rpc.MethodWorkspaceWatchPullRequest, params, &tracked); err != nil {
			return fmt.Errorf("track pull request: %w", err)
		}
		return output.PrintAny(tracked)
	},
}

var prUnwatchCmd = &cobra.Command{
	Use:   "unwatch <pull-request>",
	Short: "Stop tracking a pull request",
	Long: `Stop tracking a pull request an agent or you registered. The pull request is a URL,
owner/name#number, or the number of a tracked pull request.`,
	Example: `  yishan pr unwatch https://github.com/acme/app/pull/42`,
	Args:    cobra.ExactArgs(1),
	RunE: func(cmd *cobra.Command, args []string) error {
		client, workspaceID, err := prCommandWorkspace(cmd)
		if err != nil {
			return err
		}
		params := rpc.WorkspaceUnwatchPullRequestParams{WorkspaceID: workspaceID, Reference: args[0]}
		var response any
		if err := client.Call(cmd.Context(), rpc.MethodWorkspaceUnwatchPullRequest, params, &response); err != nil {
			return fmt.Errorf("stop tracking pull request: %w", err)
		}
		return output.PrintAny(response)
	},
}

var prListCmd = &cobra.Command{
	Use:   "list",
	Short: "List the pull requests a workspace tracks",
	Long:  `List the pull requests a workspace tracks: its branch's first, then registered ones.`,
	RunE: func(cmd *cobra.Command, _ []string) error {
		client, workspaceID, err := prCommandWorkspace(cmd)
		if err != nil {
			return err
		}
		tracked, err := listTrackedPullRequests(cmd.Context(), client, workspaceID)
		if err != nil {
			return err
		}
		return output.PrintAny(map[string]any{"workspaceId": workspaceID, "pullRequests": tracked})
	},
}

var prCmd = &cobra.Command{
	Use:   "pr",
	Short: "Pull requests a workspace tracks",
	Long:  `Track pull requests in a workspace, stop tracking them, and list them.`,
}

func init() {
	rootCmd.AddCommand(prCmd)
	for _, command := range []*cobra.Command{prWatchCmd, prUnwatchCmd, prListCmd} {
		command.Flags().String("workspace-id", "", "Workspace ID (default: the current workspace)")
		prCmd.AddCommand(command)
	}
	prWatchCmd.Flags().String("source", "user", "Who registers it: user or agent")
	prWatchCmd.Flags().String("session-id", "", "Agent session that opened the pull request")
}

// prCommandWorkspace connects to the daemon and resolves the workspace a pr
// command acts on: --workspace-id, the terminal's, or the current directory's.
func prCommandWorkspace(cmd *cobra.Command) (*daemonclient.Client, string, error) {
	client, err := resolveDaemonClient()
	if err != nil {
		return nil, "", err
	}
	workspaceID, err := flagString(cmd, "workspace-id")
	if err != nil {
		return nil, "", err
	}
	if workspaceID != "" {
		return client, workspaceID, nil
	}
	var workspaces []daemonWorkspace
	if os.Getenv(workspaceIDEnvKey) == "" {
		if err := client.Call(cmd.Context(), rpc.MethodList, nil, &workspaces); err != nil {
			return nil, "", fmt.Errorf("list workspaces from the daemon: %w", err)
		}
	}
	cwd, _ := os.Getwd()
	if workspaceID = browserWorkspaceID(workspaces, cwd); workspaceID == "" {
		return nil, "", fmt.Errorf("no Yishan workspace holds %s; pass --workspace-id", cwd)
	}
	return client, workspaceID, nil
}

func listTrackedPullRequests(
	ctx context.Context, client *daemonclient.Client, workspaceID string,
) ([]workspace.TrackedPullRequest, error) {
	var result struct {
		PullRequests []workspace.TrackedPullRequest `json:"pullRequests"`
	}
	params := rpc.WorkspaceListTrackedPullRequestsParams{WorkspaceID: workspaceID}
	if err := client.Call(ctx, rpc.MethodWorkspaceListTrackedPullRequests, params, &result); err != nil {
		return nil, fmt.Errorf("list tracked pull requests: %w", err)
	}
	return result.PullRequests, nil
}
