package daemon

import "yishan/apps/cli/internal/platform/config"

// RunConfigFrom builds the foreground daemon's settings from the CLI config
// and the resolved log file.
func RunConfigFrom(cfg config.Config, logFilePath string) RunConfig {
	return RunConfig{
		Host:         cfg.Daemon.Host,
		Port:         cfg.Daemon.Port,
		RelayEnabled: cfg.Daemon.RelayEnabled,
		RelayURL:     cfg.Daemon.RelayURL,
		RelayToken:   cfg.Daemon.RelayToken,
		LogFilePath:  logFilePath,
	}
}
