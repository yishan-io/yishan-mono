// Package terminal holds the `yishan terminal` commands for daemon terminal sessions.
package terminal

import (
	"yishan/apps/cli/cmd/cmdutil"
	"yishan/apps/cli/cmd/output"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/terminal"

	"github.com/spf13/cobra"
)

// NewCommand builds the `yishan terminal` command group.
func NewCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "terminal",
		Short: "Terminal session operations (requires running daemon)",
		Long:  `Manage terminal sessions running inside workspaces via the local daemon.`,
	}
	command.AddCommand(newListCommand(), newStartCommand(), newStopCommand(), newPortsCommand())
	return command
}

func newListCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "list",
		Short: "List terminal sessions",
		Long:  `List all active terminal sessions managed by the running daemon.`,
		Example: `  yishan terminal list
  yishan terminal list --include-exited
  yishan terminal list --output json`,
		RunE: func(cmd *cobra.Command, _ []string) error {
			verbose, err := cmd.Flags().GetBool("verbose")
			if err != nil {
				return err
			}

			includeExited, err := cmd.Flags().GetBool("include-exited")
			if err != nil {
				return err
			}

			client, err := cmdutil.ResolveDaemonClient()
			if err != nil {
				return err
			}

			var result []terminal.SessionSummary
			if err := client.Call(cmd.Context(), rpc.MethodTerminalListSessions,
				terminal.ListSessionsRequest{IncludeExited: includeExited},
				&result,
			); err != nil {
				return err
			}

			return output.PrintRenderData(renderTerminalSessionsList(result, verbose))
		},
	}
	command.Flags().Bool("include-exited", false, "include already-exited sessions")
	command.Flags().BoolP("verbose", "v", false, "show full response fields")
	return command
}

func newStartCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "start",
		Short: "Start a terminal session in a workspace",
		Long: `Start a new terminal session in the specified workspace. Returns the session ID used for subsequent ` +
			`send/read/stop calls.`,
		Example: `  yishan terminal start --workspace-id <id>
  yishan terminal start --workspace-id <id> --command bash
  yishan terminal start --workspace-id <id> --output json`,
		RunE: func(cmd *cobra.Command, _ []string) error {
			workspaceID, err := cmd.Flags().GetString("workspace-id")
			if err != nil {
				return err
			}
			shellCommand, err := cmd.Flags().GetString("command")
			if err != nil {
				return err
			}

			client, err := cmdutil.ResolveDaemonClient()
			if err != nil {
				return err
			}

			var result terminal.StartResponse
			if err := client.Call(cmd.Context(), rpc.MethodTerminalStart,
				terminal.StartRequest{WorkspaceID: workspaceID, Command: shellCommand},
				&result,
			); err != nil {
				return err
			}

			return output.PrintAny(result)
		},
	}
	command.Flags().String("workspace-id", "", "workspace ID")
	command.Flags().String("command", "", "command to run (defaults to workspace shell)")
	cobra.CheckErr(command.MarkFlagRequired("workspace-id"))
	return command
}

func newStopCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "stop",
		Short: "Stop a terminal session",
		Long:  `Stop and remove a running terminal session by its session ID.`,
		Example: `  yishan terminal stop --session-id <id>
  yishan terminal stop --session-id <id> --output json`,
		RunE: func(cmd *cobra.Command, _ []string) error {
			sessionID, err := cmd.Flags().GetString("session-id")
			if err != nil {
				return err
			}

			client, err := cmdutil.ResolveDaemonClient()
			if err != nil {
				return err
			}

			var result terminal.StopResponse
			if err := client.Call(cmd.Context(), rpc.MethodTerminalStop,
				terminal.StopRequest{SessionID: sessionID},
				&result,
			); err != nil {
				return err
			}

			return output.PrintAny(result)
		},
	}
	command.Flags().String("session-id", "", "terminal session ID")
	cobra.CheckErr(command.MarkFlagRequired("session-id"))
	return command
}

func newPortsCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "ports",
		Short: "List ports detected in terminal sessions",
		Long:  `List network ports that the daemon has detected as open across all terminal sessions.`,
		Example: `  yishan terminal ports
  yishan terminal ports --output json`,
		RunE: func(cmd *cobra.Command, _ []string) error {
			verbose, err := cmd.Flags().GetBool("verbose")
			if err != nil {
				return err
			}

			client, err := cmdutil.ResolveDaemonClient()
			if err != nil {
				return err
			}

			var result []terminal.DetectedPort
			if err := client.Call(cmd.Context(), rpc.MethodTerminalListPorts, nil, &result); err != nil {
				return err
			}

			return output.PrintRenderData(renderTerminalPortsList(result, verbose))
		},
	}
	command.Flags().BoolP("verbose", "v", false, "show full response fields")
	return command
}

func renderTerminalSessionsList(sessions []terminal.SessionSummary, includeAll bool) output.RenderData {
	rows := make([]map[string]any, 0, len(sessions))
	for _, session := range sessions {
		row := map[string]any{
			"sessionId":   session.SessionID,
			"workspaceId": session.WorkspaceID,
			"status":      session.Status,
		}
		if includeAll {
			row["pid"] = session.PID
			row["startedAt"] = session.StartedAt
			row["exitedAt"] = session.ExitedAt
		}
		rows = append(rows, row)
	}

	columns := []string{"sessionId", "workspaceId", "status"}
	if includeAll {
		columns = []string{"sessionId", "workspaceId", "status", "pid", "startedAt", "exitedAt"}
	}

	return output.RenderData{Title: "sessions", Columns: columns, Rows: rows}
}

func renderTerminalPortsList(ports []terminal.DetectedPort, includeAll bool) output.RenderData {
	rows := make([]map[string]any, 0, len(ports))
	for _, port := range ports {
		row := map[string]any{
			"port":        port.Port,
			"address":     port.Address,
			"processName": port.ProcessName,
		}
		if includeAll {
			row["sessionId"] = port.SessionID
			row["workspaceId"] = port.WorkspaceID
			row["pid"] = port.PID
		}
		rows = append(rows, row)
	}

	columns := []string{"port", "address", "processName"}
	if includeAll {
		columns = []string{"port", "address", "processName", "sessionId", "workspaceId", "pid"}
	}

	return output.RenderData{Title: "ports", Columns: columns, Rows: rows}
}
