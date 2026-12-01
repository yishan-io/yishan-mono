package runtime

import (
	"path/filepath"
	"strings"

	"yishan/apps/cli/internal/platform/config"
)

const (
	LogDirName         = "logs"
	SystemLogFileName  = "system.log"
	AccountLogFileName = "runtime.log"
)

// ResolveLogFilePath returns the default daemon log file path based on the
// config path. The log file is stored in a "logs" subdirectory next to the
// config file (e.g. ~/.yishan/profiles/<profile>/logs/system.log).
//
// If configPath is empty, falls back to $HOME/logs/system.log.
func ResolveLogFilePath(configPath string) (string, error) {
	if strings.TrimSpace(configPath) != "" {
		return filepath.Join(filepath.Dir(configPath), LogDirName, SystemLogFileName), nil
	}

	yishanHome, err := config.HomeDir()
	if err != nil {
		return "", err
	}

	return filepath.Join(yishanHome, LogDirName, SystemLogFileName), nil
}
