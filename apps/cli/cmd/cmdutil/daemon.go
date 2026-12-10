package cmdutil

import (
	"context"

	"github.com/spf13/viper"

	daemonruntime "yishan/apps/cli/internal/daemon/runtime"
	"yishan/apps/cli/internal/daemonclient"
	"yishan/apps/cli/internal/daemonctl"
	"yishan/apps/cli/internal/platform/config"
	"yishan/apps/cli/internal/upgrade"
)

// UpgradeHome upgrades the Yishan home before the daemon starts, and rereads
// the credential file when it moved.
func (deps *Deps) UpgradeHome(ctx context.Context) error {
	home, err := config.HomeDir()
	if err != nil {
		return err
	}
	report, err := upgrade.Run(ctx, home, upgrade.Options{})
	if err != nil {
		return err
	}
	if report.Status != upgrade.StatusUpgraded {
		return nil
	}
	return deps.ReadConfig()
}

// StartHomeDaemon starts the Yishan home's daemon detached, or adopts the one
// already running, and returns its state and log file.
func (deps *Deps) StartHomeDaemon() (daemonruntime.State, string, error) {
	if err := deps.UpgradeHome(context.Background()); err != nil {
		return daemonruntime.State{}, "", err
	}
	statePath, err := daemonruntime.ResolveStateFilePath()
	if err != nil {
		return daemonruntime.State{}, "", err
	}
	logFile, hasCustomLogFile, err := ResolveLogFilePath()
	if err != nil {
		return daemonruntime.State{}, "", err
	}
	state, err := daemonctl.Start(deps.DaemonStartConfig(logFile, hasCustomLogFile), statePath)
	return state, logFile, err
}

// DaemonStartConfig builds the detached daemon's start settings from the CLI
// config and the resolved log file.
func (deps *Deps) DaemonStartConfig(logFile string, hasCustomLogFile bool) daemonctl.StartConfig {
	return daemonctl.StartConfig{
		Host:             deps.Config.Daemon.Host,
		Port:             deps.Config.Daemon.Port,
		RelayEnabled:     deps.Config.Daemon.RelayEnabled,
		RelayURL:         deps.Config.Daemon.RelayURL,
		ConfigPath:       deps.Config.ConfigPath,
		LogLevel:         deps.Config.LogLevel,
		LogFile:          logFile,
		HasCustomLogFile: hasCustomLogFile,
	}
}

// ConnectStreaming opens a persistent connection to the running daemon.
func (deps *Deps) ConnectStreaming(ctx context.Context) (daemonclient.Conn, error) {
	wsURL, err := daemonctl.FindForStreaming()
	if err != nil {
		return nil, err
	}
	return daemonclient.Connect(ctx, deps.DialPersistent, wsURL)
}

// ResolveLogFilePath returns the daemon log file path from the --log-file flag
// or falls back to the default path in the Yishan home.
func ResolveLogFilePath() (string, bool, error) {
	if logFile := viper.GetString("daemon_log_file"); logFile != "" {
		return logFile, true, nil
	}
	logFile, err := daemonruntime.DaemonLogFilePath()
	return logFile, false, err
}

// ResolveDaemonClient finds the running local daemon for a single RPC call.
// It skips the health probe so a busy daemon still serves the call.
func ResolveDaemonClient() (*daemonclient.Client, error) {
	wsURL, err := daemonctl.Locate()
	if err != nil {
		return nil, err
	}
	return daemonclient.New(wsURL), nil
}
