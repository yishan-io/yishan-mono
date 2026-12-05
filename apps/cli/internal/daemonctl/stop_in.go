package daemonctl

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"time"

	"github.com/rs/zerolog/log"

	daemonruntime "yishan/apps/cli/internal/daemon/runtime"
)

// StopIn stops the daemon whose state and lock files are in dir, such as the
// run directory of a Yishan home or the root of an older layout, and waits
// for it to exit. Nothing running is not an error. It fails when the lock is
// still held afterwards.
func StopIn(dir string, timeout time.Duration) error {
	statePath := filepath.Join(dir, daemonruntime.StateFileName)
	lockPath := daemonruntime.LockFilePathForState(statePath)
	if !fileExists(statePath) && !fileExists(lockPath) {
		return nil // no daemon ever ran there; probing would create the lock file
	}
	if pid := resolveStopPID(lockPath, statePath); pid > 0 {
		log.Info().Int("pid", pid).Str("dir", dir).Msg("stopping the daemon")
		if err := stopPID(pid, timeout); err != nil && !errors.Is(err, ErrNotRunning) {
			return fmt.Errorf("stop the daemon of %s: %w", dir, err)
		}
	}
	if daemonruntime.IsLockHeld(lockPath) {
		return fmt.Errorf("a daemon still holds %s: stop it, then try again", lockPath)
	}
	return nil
}

func fileExists(path string) bool {
	_, err := os.Lstat(path)
	return err == nil
}
