package workspace

import (
	"context"
	"fmt"
	"yishan/apps/cli/internal/daemonclient"
	"yishan/apps/cli/internal/workspace/daemonrpc"

	"yishan/apps/cli/cmd/cmdutil"
	"yishan/apps/cli/cmd/output"
	"yishan/apps/cli/internal/workspace"

	"github.com/spf13/cobra"
)

func newListCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "list",
		Short: "List project workspaces",
		Long:  `List this machine's live workspaces, for one project or across all projects.`,
		Example: `  yishan workspace list --project-id <id>
  yishan workspace list --project-id <id> --output json`,
		RunE: func(cmd *cobra.Command, _ []string) error {
			verbose, err := cmd.Flags().GetBool("verbose")
			if err != nil {
				return err
			}
			projectID, err := cmdutil.FlagString(cmd, "project-id")
			if err != nil {
				return err
			}
			projects, err := loadLocalProjectWorkspaces(cmd.Context())
			if err != nil {
				return err
			}
			response, projectNames := daemonrpc.FlattenWorkspaces(projects, projectID)
			return output.PrintRenderData(
				renderWorkspacesList(response, verbose, projectID == "", projectNames),
			)
		},
	}
	command.Flags().BoolP("verbose", "v", false, "show full response fields")
	command.Flags().
		String("project-id", "", "project ID (optional; if omitted, lists workspaces across all projects)")
	return command
}

func newFindCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "find",
		Short: "Find workspace by project and workspace ID",
		Long:  `Look up a specific workspace by its ID within a project.`,
		Example: `  yishan workspace find --project-id <id> --workspace-id <id>
  yishan workspace find --project-id <id> --workspace-id <id> --output json`,
		RunE: func(cmd *cobra.Command, _ []string) error {
			projectID, workspaceID, err := workspaceRefFlags(cmd)
			if err != nil {
				return err
			}
			selected, err := findLocalWorkspace(cmd.Context(), projectID, workspaceID)
			if err != nil {
				return err
			}
			return output.PrintAny(map[string]any{"workspace": selected, "projectId": projectID})
		},
	}
	addWorkspaceRefFlags(command)
	return command
}

func (r *runner) newCreateCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "create",
		Short: "Create project worktree",
		Long: `Create a new worktree workspace inside a project.

Primary workspaces are created only during project creation.

Examples:
  # Create a worktree workspace on a new branch
  yishan workspace create --project-id <id> --branch feature/foo --source-branch main`,
		RunE: func(cmd *cobra.Command, _ []string) error {
			return r.runWorkspaceCreateViaDaemon(cmd)
		},
	}
	registerCreateFlags(command)
	return command
}

func newCloseCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "close",
		Short: "Close project workspace",
		Long: `Close a workspace. The daemon stops its processes, runs the project's post script and removes
the worktree in the background.`,
		Example: `  yishan workspace close --project-id <id> --workspace-id <id>`,
		RunE: func(cmd *cobra.Command, _ []string) error {
			projectID, workspaceID, err := workspaceRefFlags(cmd)
			if err != nil {
				return err
			}
			if _, err := findLocalWorkspace(cmd.Context(), projectID, workspaceID); err != nil {
				return err
			}
			client, err := cmdutil.ResolveDaemonClient()
			if err != nil {
				return err
			}
			var response any
			params := map[string]any{"workspaceId": workspaceID}
			if err := client.Call(cmd.Context(), "workspace.close", params, &response); err != nil {
				return fmt.Errorf("failed to close workspace: %w", err)
			}
			return output.PrintAny(response)
		},
	}
	addWorkspaceRefFlags(command)
	return command
}

// runner runs the workspace commands that stream from the daemon.
type runner struct {
	// connect opens the persistent daemon connection of workspace creation.
	connect func(ctx context.Context) (daemonclient.Conn, error)
}

// NewCommand builds the `yishan workspace` command group.
func NewCommand(deps *cmdutil.Deps) *cobra.Command {
	r := &runner{connect: deps.ConnectStreaming}
	command := &cobra.Command{
		Use:   "workspace",
		Short: "Workspace operations",
		Long:  `Create, list, find, and close workspaces within a Yishan project.`,
	}
	command.AddCommand(newListCommand(), newFindCommand(), r.newCreateCommand(), newCloseCommand())
	return command
}

// addWorkspaceRefFlags adds the required --project-id and --workspace-id.
func addWorkspaceRefFlags(command *cobra.Command) {
	command.Flags().String("project-id", "", "project ID")
	command.Flags().String("workspace-id", "", "workspace ID")
	cobra.CheckErr(command.MarkFlagRequired("project-id"))
	cobra.CheckErr(command.MarkFlagRequired("workspace-id"))
}

// registerCreateFlags adds the workspace create flags.
func registerCreateFlags(command *cobra.Command) {
	command.Flags().String("project-id", "", "project ID")
	command.Flags().String("branch", "", "branch name for worktree")
	command.Flags().String("source-branch", "", "source branch for worktree")
	command.Flags().String("name", "", "workspace name for worktree path")
	command.Flags().String("task-run-prompt", "", "initial prompt for task run agent")
	command.Flags().String("task-run-model", "", "model override for task run agent")
	command.Flags().String("task-run-agent", "", "agent for the task run: yishan (default) or claude")
	cobra.CheckErr(command.MarkFlagRequired("project-id"))
}

func buildTaskRunConfig(prompt, model, agentKind string) *workspace.TaskRunConfig {
	if prompt == "" {
		return nil
	}
	return &workspace.TaskRunConfig{
		AgentKind: agentKind,
		Prompt:    prompt,
		Model:     model,
	}
}
