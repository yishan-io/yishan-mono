package runtime

import (
	"path/filepath"

	"yishan/apps/cli/internal/platform/config"
)

const (
	logDirName         = "logs"
	systemLogFileName  = "system.log"
	accountLogFileName = "runtime.log"
)

// SystemLogFilePath returns the daemon log used before the account is known:
// logs/system.log next to the config file, which by default is the Yishan
// home. An empty configPath uses the Yishan home.
func SystemLogFilePath(configPath string) (string, error) {
	if configPath != "" {
		return filepath.Join(filepath.Dir(configPath), logDirName, systemLogFileName), nil
	}
	yishanHome, err := config.HomeDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(yishanHome, logDirName, systemLogFileName), nil
}

// AccountLogFilePath returns the daemon log used once the account is known:
// logs/runtime.log inside the account data dir.
func AccountLogFilePath(accountDir string) string {
	return filepath.Join(accountDir, logDirName, accountLogFileName)
}
