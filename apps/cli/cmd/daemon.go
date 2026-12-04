package cmd

import (
	"errors"
	"fmt"
	"net"
	"os"
	"strconv"
	"time"

	"github.com/rs/zerolog/log"
	"github.com/spf13/cobra"
	"github.com/spf13/viper"
	"yishan/apps/cli/cmd/output"
	"yishan/apps/cli/internal/account"
	"yishan/apps/cli/internal/daemon"
	daemonruntime "yishan/apps/cli/internal/daemon/runtime"
	"yishan/apps/cli/internal/daemonclient"
	"yishan/apps/cli/internal/daemonctl"
	"yishan/apps/cli/internal/platform/config"
)

var daemonCmd = &cobra.Command{
	Use:               "daemon",
	Short:             "Manage workspace daemon service",
	Long:              `Manage the workspace daemon service that serves operations over WebSocket JSON-RPC.`,
	PersistentPreRunE: migrateLegacyProfile,
}

// migrateLegacyProfile moves the pre-0.28 profiles/default/ up to the Yishan
// home before a command looks for or starts the daemon, and rereads the
// credential file when it moved. It does nothing once the move is done.
func migrateLegacyProfile(_ *cobra.Command, _ []string) error {
	yishanHome, err := config.HomeDir()
	if err != nil {
		return err
	}
	moved, err := daemonctl.MigrateLegacyProfile(yishanHome)
	if err != nil {
		return fmt.Errorf("migrate %s: %w", daemonctl.LegacyProfileDir(yishanHome), err)
	}
	if !moved {
		return nil
	}
	return readAppConfig()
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
	Args: cobra.NoArgs,
	RunE: runDaemon,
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
	statePath, err := daemonruntime.ResolveStateFilePath(appConfig.ConfigPath)
	if err != nil {
		return err
	}

	logFile, hasCustomLogFile, err := resolveLogFilePath()
	if err != nil {
		return err
	}

	if err := configureDaemonLogFile(logFile); err != nil {
		return fmt.Errorf("configure daemon log file: %w", err)
	}
	defer closeDaemonLogFile()

	log.Info().Str("log_file", logFile).Msg("daemon log file configured")

	return daemon.Run(buildRunConfig(logFile, hasCustomLogFile), statePath, account.New(&appConfig))
}

func startDaemon(_ *cobra.Command, _ []string) error {
	state, logFile, err := startHomeDaemon()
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

// startHomeDaemon starts the Yishan home's daemon detached, or adopts the one
// already running, and returns its state and log file.
func startHomeDaemon() (daemonruntime.State, string, error) {
	if err := migrateLegacyProfile(nil, nil); err != nil {
		return daemonruntime.State{}, "", err
	}
	statePath, err := daemonruntime.ResolveStateFilePath(appConfig.ConfigPath)
	if err != nil {
		return daemonruntime.State{}, "", err
	}
	logFile, hasCustomLogFile, err := resolveLogFilePath()
	if err != nil {
		return daemonruntime.State{}, "", err
	}
	state, err := daemonctl.Start(daemonctl.StartConfig{
		Host:             appConfig.Daemon.Host,
		Port:             appConfig.Daemon.Port,
		RelayEnabled:     appConfig.Daemon.RelayEnabled,
		RelayURL:         appConfig.Daemon.RelayURL,
		ConfigPath:       appConfig.ConfigPath,
		LogLevel:         appConfig.LogLevel,
		LogFile:          logFile,
		HasCustomLogFile: hasCustomLogFile,
	}, statePath)
	return state, logFile, err
}

func stopDaemon(_ *cobra.Command, _ []string) error {
	statePath, err := daemonruntime.ResolveStateFilePath(appConfig.ConfigPath)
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
	statePath, err := daemonruntime.ResolveStateFilePath(appConfig.ConfigPath)
	if err != nil {
		return err
	}

	logFile, hasCustomLogFile, err := resolveLogFilePath()
	if err != nil {
		return err
	}

	state, err := daemonctl.Restart(
		daemonctl.StartConfig{
			Host:             appConfig.Daemon.Host,
			Port:             appConfig.Daemon.Port,
			RelayEnabled:     appConfig.Daemon.RelayEnabled,
			RelayURL:         appConfig.Daemon.RelayURL,
			ConfigPath:       appConfig.ConfigPath,
			LogLevel:         appConfig.LogLevel,
			LogFile:          logFile,
			HasCustomLogFile: hasCustomLogFile,
		},
		statePath,
		10*time.Second,
		5*time.Second,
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

// buildRunConfig assembles a daemon.RunConfig from the current appConfig.
// It is used by the foreground daemon run command.
func buildRunConfig(logFilePath string, hasCustomLogFile bool) daemon.RunConfig {
	return daemon.RunConfig{
		Host:             appConfig.Daemon.Host,
		Port:             appConfig.Daemon.Port,
		RelayEnabled:     appConfig.Daemon.RelayEnabled,
		RelayURL:         appConfig.Daemon.RelayURL,
		RelayToken:       appConfig.Daemon.RelayToken,
		LogFilePath:      logFilePath,
		HasCustomLogFile: hasCustomLogFile,
		LogFileWriter:    activeLogFileWriter,
	}
}

// resolveLogFilePath returns the daemon log file path from the --log-file flag
// or falls back to the default path in the Yishan home.
func resolveLogFilePath() (string, bool, error) {
	if logFile := viper.GetString("daemon_log_file"); logFile != "" {
		return logFile, true, nil
	}
	logFile, err := daemonruntime.SystemLogFilePath(appConfig.ConfigPath)
	return logFile, false, err
}

func statusDaemon(_ *cobra.Command, _ []string) error {
	statePath, err := daemonruntime.ResolveStateFilePath(appConfig.ConfigPath)
	if err != nil {
		return err
	}

	lockPath, err := daemonruntime.ResolveLockFilePath(appConfig.ConfigPath)
	if err != nil {
		return err
	}

	logFile, _, _ := resolveLogFilePath()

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
		String("log-file", "", "daemon log file path (default: logs/system.log in the Yishan home)")

	cobra.CheckErr(viper.BindPFlag("daemon_host", daemonCmd.PersistentFlags().Lookup("host")))
	cobra.CheckErr(viper.BindPFlag("daemon_port", daemonCmd.PersistentFlags().Lookup("port")))
	cobra.CheckErr(viper.BindPFlag("daemon_relay_enabled", daemonCmd.PersistentFlags().Lookup("relay-enabled")))
	cobra.CheckErr(viper.BindPFlag("daemon_relay_url", daemonCmd.PersistentFlags().Lookup("relay-url")))
	cobra.CheckErr(viper.BindPFlag("daemon_relay_token", daemonCmd.PersistentFlags().Lookup("relay-token")))
	cobra.CheckErr(viper.BindPFlag("daemon_log_file", daemonCmd.PersistentFlags().Lookup("log-file")))
}

// resolveDaemonClient finds the running local daemon for a single RPC call.
// It skips the health probe so a busy daemon still serves the call.
func resolveDaemonClient() (*daemonclient.Client, error) {
	wsURL, err := daemonctl.Locate(appConfig.ConfigPath)
	if err != nil {
		return nil, err
	}
	return daemonclient.New(wsURL), nil
}

// findDaemonForStreaming adds recovery hints for MCP and workspace creation.
func findDaemonForStreaming() (string, error) {
	wsURL, err := daemonctl.Find(appConfig.ConfigPath)
	if errors.Is(err, daemonctl.ErrNotRunning) {
		return "", fmt.Errorf("%w\n\nStart the daemon with: yishan daemon start", err)
	}
	return wsURL, err
}
