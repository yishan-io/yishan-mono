package workspace

import (
	"fmt"
	"io"
	"strings"

	"github.com/spf13/cobra"

	"yishan/apps/cli/cmd/cmdutil"
	"yishan/apps/cli/internal/daemonclient"
	"yishan/apps/cli/internal/workspace"
	"yishan/apps/cli/internal/workspace/daemonrpc"
)

func (r *runner) runWorkspaceCreateViaDaemon(cmd *cobra.Command) error {
	request, err := buildWorkspaceCreateRPCRequest(cmd)
	if err != nil {
		return err
	}

	client, err := r.connect(cmd.Context())
	if err != nil {
		return err
	}
	defer client.Close()

	return createWorkspaceWithDaemonClient(cmd, client, request)
}

func createWorkspaceWithDaemonClient(
	cmd *cobra.Command,
	client daemonclient.Conn,
	request daemonrpc.CreateRequest,
) error {
	out := cmd.OutOrStdout()
	workspaceID, completed, err := daemonrpc.Create(cmd.Context(), client, request, daemonrpc.CreateHooks{
		Subscribed: func() { fmt.Fprintln(out, "Creating workspace...") },
		Progress: func(event workspace.CreateProgressEvent) {
			fmt.Fprintln(out, renderWorkspaceCreateProgress(event))
		},
	})
	if err != nil {
		return err
	}
	renderWorkspaceCreateCompletion(out, workspaceID, completed)
	return nil
}

func buildWorkspaceCreateRPCRequest(cmd *cobra.Command) (daemonrpc.CreateRequest, error) {
	values, err := cmdutil.FlagStrings(cmd, "project-id", "branch", "source-branch", "name")
	if err != nil {
		return daemonrpc.CreateRequest{}, err
	}
	taskRun, err := taskRunFromFlags(cmd)
	if err != nil {
		return daemonrpc.CreateRequest{}, err
	}

	if values["branch"] == "" {
		return daemonrpc.CreateRequest{}, fmt.Errorf("branch is required for worktree workspaces")
	}
	if values["source-branch"] == "" {
		return daemonrpc.CreateRequest{}, fmt.Errorf("source-branch is required for worktree workspaces")
	}

	return daemonrpc.CreateRequest{
		ProjectID:     values["project-id"],
		Branch:        values["branch"],
		SourceBranch:  values["source-branch"],
		WorkspaceName: values["name"],
		TaskRun:       taskRun,
	}, nil
}

// taskRunFromFlags reads the --task-run-* flags; nil when no prompt is given.
func taskRunFromFlags(cmd *cobra.Command) (*workspace.TaskRunConfig, error) {
	values, err := cmdutil.FlagStrings(cmd, "task-run-prompt", "task-run-model", "task-run-agent")
	if err != nil {
		return nil, err
	}
	return buildTaskRunConfig(values["task-run-prompt"], values["task-run-model"], values["task-run-agent"]), nil
}

func renderWorkspaceCreateProgress(event workspace.CreateProgressEvent) string {
	stepID := event.StepID
	if stepID == "complete" {
		stepID = "workspace"
	}

	status := string(event.Status)
	message := event.Message
	line := fmt.Sprintf("  %-10s %s", stepID, status)
	if message != "" {
		line += "  " + message
	}
	return line
}

func renderWorkspaceCreateCompletion(out io.Writer, workspaceID string, completed *daemonrpc.CompletedEvent) {
	fmt.Fprintf(out, "\nCreated: %s", workspaceID)
	if path := completed.WorktreePath; path != "" {
		fmt.Fprintf(out, "  %s", path)
	}
	fmt.Fprintln(out)
	if status := completed.TaskRunStatus; status != "" {
		fmt.Fprintln(out, "Task run:", status)
		if sessionID := completed.TaskRunSessionID; sessionID != "" {
			fmt.Fprintln(out, "Task run session:", sessionID)
			if agent := completed.TaskRunAgent; agent != "" {
				fmt.Fprintln(out, "Task run agent:", agent)
			}
		}
		if title := completed.TaskRunTitle; title != "" {
			fmt.Fprintln(out, "Task run title:", strings.Join(strings.Fields(title), " "))
		}
	}
}
