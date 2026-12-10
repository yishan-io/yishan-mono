package daemon

import (
	"context"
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

func (r *runner) newStartCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "start",
		Short: "Start daemon in background",
		Long: `Start the daemon process in the background.

Idempotent — if a healthy daemon is already running this command exits
successfully without starting a second instance. If a stale state file is
found (process no longer alive) it is removed and a fresh daemon is started.`,
		Example: `  yishan daemon start`,
		Args:    cobra.NoArgs,
		RunE:    r.startDaemon,
	}
	return command
}

func (r *runner) newRunCommand() *cobra.Command {
	command := &cobra.Command{
		Use:    "run",
		Hidden: true,
		Short:  "Run daemon in foreground",
		Long: `Run the daemon in the foreground. Useful for debugging — logs go directly
to the terminal and the process exits when you press Ctrl-C.`,
		Example: `  yishan daemon run
  yishan daemon run --log-level debug`,
		Args:    cobra.NoArgs,
		PreRunE: r.upgradeHome,
		RunE:    r.runDaemon,
	}
	return command
}

func newStopCommand() *cobra.Command {
	command := &cobra.Command{
		Use:     "stop",
		Short:   "Stop running daemon",
		Long:    `Send a shutdown signal to the running daemon and wait for it to exit.`,
		Example: `  yishan daemon stop`,
		Args:    cobra.NoArgs,
		RunE:    stopDaemon,
	}
	return command
}

func (r *runner) newRestartCommand() *cobra.Command {
	command := &cobra.Command{
		Use:     "restart",
		Short:   "Restart daemon in background",
		Long:    `Stop the running daemon (if any) and start a fresh one in the background.`,
		Example: `  yishan daemon restart`,
		Args:    cobra.NoArgs,
		PreRunE: r.upgradeHome,
		RunE:    r.restartDaemon,
	}
	return command
}

func newStatusCommand() *cobra.Command {
	command := &cobra.Command{
		Use:   "status",
		Short: "Show daemon status",
		Long:  `Show whether the daemon is running and, if so, its PID, listen address, start time, and uptime.`,
		Example: `  yishan daemon status
  yishan daemon status --output json`,
		Args: cobra.NoArgs,
		RunE: statusDaemon,
	}
	return command
}

func (r *runner) runDaemon(_ *cobra.Command, _ []string) error {
	statePath, err := daemonruntime.ResolveStateFilePath()
	if err != nil {
		return err
	}

	logFile, _, err := cmdutil.ResolveLogFilePath()
	if err != nil {
		return err
	}

	if err := r.deps.ConfigureDaemonLogFile(logFile); err != nil {
		return fmt.Errorf("configure daemon log file: %w", err)
	}
	defer r.deps.CloseDaemonLogFile()

	log.Info().Str("log_file", logFile).Msg("daemon log file configured")

	return daemon.Run(daemon.RunConfigFrom(r.deps.Config, logFile), statePath, account.New(&r.deps.Config))
}

func (r *runner) startDaemon(_ *cobra.Command, _ []string) error {
	state, logFile, err := r.deps.StartHomeDaemon()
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

func (r *runner) restartDaemon(_ *cobra.Command, _ []string) error {
	statePath, err := daemonruntime.ResolveStateFilePath()
	if err != nil {
		return err
	}

	logFile, hasCustomLogFile, err := cmdutil.ResolveLogFilePath()
	if err != nil {
		return err
	}

	state, err := daemonctl.Restart(
		r.deps.DaemonStartConfig(logFile, hasCustomLogFile),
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
			return output.PrintRenderData(stoppedStatus(statePath, logFile))
		}
		return err
	}

	if !daemonruntime.IsProcessRunning(state.PID) {
		if removeErr := daemonruntime.RemoveState(statePath); removeErr != nil {
			log.Warn().Err(removeErr).Str("state_path", statePath).Msg("failed to remove stale daemon state file")
		}
		return output.PrintRenderData(staleStatus(state, statePath, logFile))
	}

	return output.PrintRenderData(runningStatus(state, lockPath, statePath, logFile))
}

// stoppedStatus is the status of a daemon without a state file.
func stoppedStatus(statePath, logFile string) output.RenderData {
	return output.RenderData{
		Title:   "daemon",
		Columns: []string{"running", "statePath", "logFile"},
		Rows: []map[string]any{{
			"running":   false,
			"statePath": statePath,
			"logFile":   logFile,
		}},
	}
}

// staleStatus is the status of a daemon whose process is gone.
func staleStatus(state daemonruntime.State, statePath, logFile string) output.RenderData {
	return output.RenderData{
		Title:   "daemon",
		Columns: []string{"running", "pid", "statePath", "logFile"},
		Rows: []map[string]any{{
			"running":   false,
			"pid":       state.PID,
			"statePath": statePath,
			"logFile":   logFile,
		}},
	}
}

// runningStatus is the status of a running daemon.
func runningStatus(state daemonruntime.State, lockPath, statePath, logFile string) output.RenderData {
	return output.RenderData{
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
	}
}

// runner runs the daemon commands that read the CLI config.
type runner struct {
	deps *cmdutil.Deps
}

// NewCommand builds the `yishan daemon` command group.
func NewCommand(deps *cmdutil.Deps) *cobra.Command {
	r := &runner{deps: deps}
	command := &cobra.Command{
		Use:   "daemon",
		Short: "Manage workspace daemon service",
		Long:  `Manage the workspace daemon service that serves operations over WebSocket JSON-RPC.`,
	}
	command.AddCommand(
		r.newStartCommand(), r.newRunCommand(), newStopCommand(), r.newRestartCommand(), newStatusCommand(),
	)
	registerDaemonFlags(command)
	return command
}

// registerDaemonFlags adds the daemon settings every daemon command shares.
func registerDaemonFlags(command *cobra.Command) {
	flags := command.PersistentFlags()
	flags.String("host", "127.0.0.1", "daemon listen host")
	flags.Int("port", 0, "daemon listen port (0 = random)")
	flags.Bool("relay-enabled", true, "connect daemon to relay over outbound websocket")
	flags.String("relay-url", "https://relay.yishan.io", "relay websocket URL (wss://.../ws)")
	flags.String("relay-token", "", "static relay JWT for local dev (bypasses API token minting)")
	flags.String("log-file", "", "daemon log file path (default: logs/daemon.log in the Yishan home)")

	cobra.CheckErr(viper.BindPFlag("daemon_host", flags.Lookup("host")))
	cobra.CheckErr(viper.BindPFlag("daemon_port", flags.Lookup("port")))
	cobra.CheckErr(viper.BindPFlag("daemon_relay_enabled", flags.Lookup("relay-enabled")))
	cobra.CheckErr(viper.BindPFlag("daemon_relay_url", flags.Lookup("relay-url")))
	cobra.CheckErr(viper.BindPFlag("daemon_relay_token", flags.Lookup("relay-token")))
	cobra.CheckErr(viper.BindPFlag("daemon_log_file", flags.Lookup("log-file")))
}

// upgradeHome upgrades the Yishan home before a daemon command runs.
func (r *runner) upgradeHome(cmd *cobra.Command, _ []string) error {
	ctx := cmd.Context()
	if ctx == nil {
		ctx = context.Background()
	}
	return r.deps.UpgradeHome(ctx)
}
