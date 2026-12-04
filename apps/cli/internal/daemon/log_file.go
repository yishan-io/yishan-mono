package daemon

import (
	"path/filepath"

	daemonruntime "yishan/apps/cli/internal/daemon/runtime"
	"yishan/apps/cli/internal/platform/config"
)

// accountLogFilePath returns the log file to use once bootstrap knows the
// active account. A custom log path stays as is. Without a known account,
// ResolveAccountDataDir returns the Yishan home, and the system log stays.
func accountLogFilePath(cfg RunConfig, credentialPath string) (string, error) {
	if cfg.HasCustomLogFile || cfg.LogFilePath == "" {
		return cfg.LogFilePath, nil
	}
	accountDir, err := config.ResolveAccountDataDir(credentialPath)
	if err != nil {
		return "", err
	}
	if accountDir == filepath.Dir(credentialPath) {
		return cfg.LogFilePath, nil
	}
	return daemonruntime.AccountLogFilePath(accountDir), nil
}

// switchToAccountLog moves structured daemon output to the account log after
// identity resolution. The system log stays where it is.
func switchToAccountLog(cfg *RunConfig, credentialPath string) error {
	path, err := accountLogFilePath(*cfg, credentialPath)
	if err != nil || path == cfg.LogFilePath {
		return err
	}
	if cfg.LogFileWriter != nil {
		if err := cfg.LogFileWriter.SwitchPath(path); err != nil {
			return err
		}
	}
	cfg.LogFilePath = path
	return nil
}
