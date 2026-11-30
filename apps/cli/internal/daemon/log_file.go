package daemon

import (
	"path/filepath"

	daemonruntime "yishan/apps/cli/internal/daemon/runtime"
	"yishan/apps/cli/internal/platform/config"
)

// resolveRuntimeLogFilePath returns the log file used after bootstrap resolves
// the active account. Custom log paths remain unchanged, and unknown accounts
// continue using the profile log path.
func resolveRuntimeLogFilePath(cfg RunConfig, credentialPath string) (string, error) {
	if cfg.HasCustomLogFile || cfg.LogFilePath == "" {
		return cfg.LogFilePath, nil
	}
	accountDir, err := config.ResolveAccountDataDir(credentialPath)
	if err != nil {
		return "", err
	}
	profileDir := filepath.Dir(credentialPath)
	if accountDir == profileDir {
		return cfg.LogFilePath, nil
	}
	accountID, err := filepath.Rel(filepath.Join(profileDir, config.AccountDirName), accountDir)
	if err != nil || !config.IsSafeAccountUserID(accountID) {
		return cfg.LogFilePath, nil
	}
	return filepath.Join(accountDir, daemonruntime.LogDirName, daemonruntime.RuntimeLogFileName), nil
}

// switchRuntimeLogFile changes structured daemon output to the account log
// after identity resolution. Existing profile logs intentionally stay put.
func switchRuntimeLogFile(cfg *RunConfig, credentialPath string) error {
	runtimePath, err := resolveRuntimeLogFilePath(*cfg, credentialPath)
	if err != nil || runtimePath == cfg.LogFilePath {
		return err
	}
	if cfg.LogFileWriter != nil {
		if err := cfg.LogFileWriter.SwitchPath(runtimePath); err != nil {
			return err
		}
	}
	cfg.LogFilePath = runtimePath
	return nil
}
