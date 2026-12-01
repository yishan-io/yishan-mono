package runtime

import (
	"path/filepath"

	"yishan/apps/cli/internal/platform/config"
)

const (
	logDirName         = "logs"
	profileLogFileName = "system.log"
	accountLogFileName = "runtime.log"
)

// ProfileLogFilePath returns the daemon log used before the account is known:
// logs/system.log next to the config file (for example
// ~/.yishan/profiles/<profile>/logs/system.log). An empty configPath uses
// the yishan home directory.
func ProfileLogFilePath(configPath string) (string, error) {
	if configPath != "" {
		return filepath.Join(filepath.Dir(configPath), logDirName, profileLogFileName), nil
	}
	yishanHome, err := config.HomeDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(yishanHome, logDirName, profileLogFileName), nil
}

// AccountLogFilePath returns the daemon log used once the account is known:
// logs/runtime.log inside the account data dir.
func AccountLogFilePath(accountDir string) string {
	return filepath.Join(accountDir, logDirName, accountLogFileName)
}
