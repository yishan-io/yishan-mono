package runtime

import (
	"path/filepath"

	"yishan/apps/cli/internal/platform/config"
)

const daemonLogFileName = "daemon.log"

// DaemonLogFilePath returns the daemon log: logs/daemon.log in the Yishan home.
func DaemonLogFilePath() (string, error) {
	logDir, err := config.LogDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(logDir, daemonLogFileName), nil
}
