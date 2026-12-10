package cmd

import (
	"errors"
	"fmt"
	"net"
	"os"
	"strconv"
	"time"

	"yishan/apps/cli/cmd/cmdutil"
	"yishan/apps/cli/cmd/output"
	"yishan/apps/cli/internal/account"
	"yishan/apps/cli/internal/daemon"
	daemonruntime "yishan/apps/cli/internal/daemon/runtime"
	"yishan/apps/cli/internal/daemonctl"

	"github.com/rs/zerolog/log"
	"github.com/spf13/cobra"
	"github.com/spf13/viper"
)

var daemonCmd = &cobra.Command{
	Use:   "daemon",
	Short: "Manage workspace daemon service",
	Long:  `Manage the workspace daemon service that serves operations over WebSocket JSON-RPC.`,
}

var daemonStartCmd = &cobra.Command{
	Use:   "start",
	Short: "Start daemon in background",
	Long: `Start the daemon process in the background.

Idempotent — if a healthy daemon is already running this command exits
successfully without starting a second instance. If a stale state file is
found (process no longer alive) it is removed and a fresh daemon is started.`,
	Example: `  yishan daemon start`,
	Args:    cobra.NoArgs,
	RunE:    startDaemon,
}

var daemonRunCmd = &cobra.Command{
	Use:    "run",
	Hidden: true,
	Short:  "Run daemon in foreground",
	Long: `Run the daemon in the foreground. Useful for debugging — logs go directly
to the terminal and the process exits when you press Ctrl-C.`,
	Example: `  yishan daemon run
  yishan daemon run --log-level debug`,
	Args:    cobra.NoArgs,
	PreRunE: upgradeHome,
	RunE:    runDaemon,
}

var daemonStopCmd = &cobra.Command{
	Use:     "stop",
	Short:   "Stop running daemon",
	Long:    `Send a shutdown signal to the running daemon and wait for it to exit.`,
	Example: `  yishan daemon stop`,
	Args:    cobra.NoArgs,
	RunE:    stopDaemon,
}

var daemonRestartCmd = &cobra.Command{
	Use:     "restart",
	Short:   "Restart daemon in background",
	Long:    `Stop the running daemon (if any) and start a fresh one in the background.`,
	Example: `  yishan daemon restart`,
	Args:    cobra.NoArgs,
	PreRunE: upgradeHome,
	RunE:    restartDaemon,
}

var daemonStatusCmd = &cobra.Command{
	Use:   "status",
	Short: "Show daemon status",
	Long:  `Show whether the daemon is running and, if so, its PID, listen address, start time, and uptime.`,
	Example: `  yishan daemon status
  yishan daemon status --output json`,
	Args: cobra.NoArgs,
	RunE: statusDaemon,
}

func runDaemon(_ *cobra.Command, _ []string) error {
	statePath, err := daemonruntime.ResolveStateFilePath()
	if err != nil {
		return err
	}

	logFile, _, err := cmdutil.ResolveLogFilePath()
	if err != nil {
		return err
	}

	if err := deps.ConfigureDaemonLogFile(logFile); err != nil {
		return fmt.Errorf("configure daemon log file: %w", err)
	}
	defer deps.CloseDaemonLogFile()

	log.Info().Str("log_file", logFile).Msg("daemon log file configured")

	return daemon.Run(daemon.RunConfigFrom(deps.Config, logFile), statePath, account.New(&deps.Config))
}

func startDaemon(_ *cobra.Command, _ []string) error {
	state, logFile, err := deps.StartHomeDaemon()
	if err != nil {
		return err
	}
	log.Info().
		Int("pid", state.PID).
		Str("address", net.JoinHostPort(state.Host, strconv.Itoa(state.Port))).
		Str("log_file", logFile).
		Msg("daemon running")
	return nil
}

func stopDaemon(_ *cobra.Command, _ []string) error {
	statePath, err := daemonruntime.ResolveStateFilePath()
	if err != nil {
		return err
	}

	state, err := daemonctl.Stop(statePath, 10*time.Second)
	if err != nil {
		if errors.Is(err, daemonctl.ErrNotRunning) {
			return nil
		}
		return err
	}

	log.Info().Int("pid", state.PID).Msg("daemon stopped")
	return nil

}

func restartDaemon(_ *cobra.Command, _ []string) error {
	statePath, err := daemonruntime.ResolveStateFilePath()
	if err != nil {
		return err
	}

	logFile, hasCustomLogFile, err := cmdutil.ResolveLogFilePath()
	if err != nil {
		return err
	}

	state, err := daemonctl.Restart(
		deps.DaemonStartConfig(logFile, hasCustomLogFile),
		statePath,
		10*time.Second,
		daemonctl.DefaultReadyTimeout,
	)
	if err != nil {
		return err
	}

	log.Info().
		Int("pid", state.PID).
		Str("address", net.JoinHostPort(state.Host, strconv.Itoa(state.Port))).
		Msg("daemon restarted")
	return nil

}

func statusDaemon(_ *cobra.Command, _ []string) error {
	statePath, err := daemonruntime.ResolveStateFilePath()
	if err != nil {
		return err
	}

	lockPath, err := daemonruntime.ResolveLockFilePath()
	if err != nil {
		return err
	}

	logFile, _, _ := cmdutil.ResolveLogFilePath()

	state, err := daemonruntime.LoadState(statePath)
	if err != nil {
		if os.IsNotExist(err) {
			return output.PrintRenderData(output.RenderData{
				Title:   "daemon",
				Columns: []string{"running", "statePath", "logFile"},
				Rows: []map[string]any{{
					"running":   false,
					"statePath": statePath,
					"logFile":   logFile,
				}},
			})
		}
		return err
	}

	if !daemonruntime.IsProcessRunning(state.PID) {
		if removeErr := daemonruntime.RemoveState(statePath); removeErr != nil {
			log.Warn().Err(removeErr).Str("state_path", statePath).Msg("failed to remove stale daemon state file")
		}

		return output.PrintRenderData(output.RenderData{
			Title:   "daemon",
			Columns: []string{"running", "pid", "statePath", "logFile"},
			Rows: []map[string]any{{
				"running":   false,
				"pid":       state.PID,
				"statePath": statePath,
				"logFile":   logFile,
			}},
		})
	}

	return output.PrintRenderData(output.RenderData{
		Title: "daemon",
		Columns: []string{
			"running",
			"pid",
			"address",
			"startedAt",
			"uptime",
			"lockPath",
			"lockHolderPID",
			"statePath",
			"logFile",
		},
		Rows: []map[string]any{{
			"running":       true,
			"pid":           state.PID,
			"address":       net.JoinHostPort(state.Host, strconv.Itoa(state.Port)),
			"startedAt":     state.StartedAt.UTC().Format(time.RFC3339),
			"uptime":        time.Since(state.StartedAt).Round(time.Second).String(),
			"lockPath":      lockPath,
			"lockHolderPID": daemonruntime.LockHolderPID(lockPath),
			"statePath":     statePath,
			"logFile":       logFile,
		}},
	})
}

func init() {
	rootCmd.AddCommand(daemonCmd)
	daemonCmd.AddCommand(daemonStartCmd)
	daemonCmd.AddCommand(daemonRunCmd)
	daemonCmd.AddCommand(daemonStopCmd)
	daemonCmd.AddCommand(daemonRestartCmd)
	daemonCmd.AddCommand(daemonStatusCmd)

	daemonCmd.PersistentFlags().String("host", "127.0.0.1", "daemon listen host")
	daemonCmd.PersistentFlags().Int("port", 0, "daemon listen port (0 = random)")
	daemonCmd.PersistentFlags().Bool("relay-enabled", true, "connect daemon to relay over outbound websocket")
	daemonCmd.PersistentFlags().String("relay-url", "https://relay.yishan.io", "relay websocket URL (wss://.../ws)")
	daemonCmd.PersistentFlags().String("relay-token", "", "static relay JWT for local dev (bypasses API token minting)")
	daemonCmd.PersistentFlags().
		String("log-file", "", "daemon log file path (default: logs/daemon.log in the Yishan home)")

	cobra.CheckErr(viper.BindPFlag("daemon_host", daemonCmd.PersistentFlags().Lookup("host")))
	cobra.CheckErr(viper.BindPFlag("daemon_port", daemonCmd.PersistentFlags().Lookup("port")))
	cobra.CheckErr(viper.BindPFlag("daemon_relay_enabled", daemonCmd.PersistentFlags().Lookup("relay-enabled")))
	cobra.CheckErr(viper.BindPFlag("daemon_relay_url", daemonCmd.PersistentFlags().Lookup("relay-url")))
	cobra.CheckErr(viper.BindPFlag("daemon_relay_token", daemonCmd.PersistentFlags().Lookup("relay-token")))
	cobra.CheckErr(viper.BindPFlag("daemon_log_file", daemonCmd.PersistentFlags().Lookup("log-file")))
}
