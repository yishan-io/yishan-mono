package runtime

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
)

// errDaemonLocked is returned when another live daemon already holds the
// exclusive lock per Yishan home.
var errDaemonLocked = errors.New("daemon already running for this Yishan home")

// lockFileName is the daemon lock file of a Yishan home, stored next to daemon.state.json.
const lockFileName = "daemon.lock"

// ResolveLockFilePath returns the daemon lock file path of the Yishan home.
func ResolveLockFilePath() (string, error) {
	statePath, err := ResolveStateFilePath()
	if err != nil {
		return "", err
	}
	return LockFilePathForState(statePath), nil
}

// LockFilePathForState returns the lock file path next to a daemon state file.
func LockFilePathForState(statePath string) string {
	return filepath.Join(filepath.Dir(statePath), lockFileName)
}

// daemonLock is an exclusive advisory lock scoped to one Yishan home.
// The lock is released when Release is called or when the owning process
// exits, even on SIGKILL, so stale locks never accumulate.
type daemonLock struct {
	file *os.File
}

// AcquireLock takes the daemon lock, returning errDaemonLocked when
// another live daemon holds it. The holder PID is written to the lock file
// for diagnostics; it is best-effort and never relied on for correctness.
func AcquireLock(path string) (*daemonLock, error) {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return nil, fmt.Errorf("create daemon lock dir: %w", err)
	}
	file, err := tryAcquireDaemonLock(path)
	if err != nil {
		return nil, err
	}
	_ = writeLockHolderPID(file, os.Getpid())
	return &daemonLock{file: file}, nil
}

// Release drops the lock. It is safe to call multiple times or on a nil lock.
func (l *daemonLock) Release() {
	if l == nil || l.file == nil {
		return
	}
	_ = l.file.Close()
	l.file = nil
}

// IsLockHeld reports whether another live daemon currently holds the lock.
func IsLockHeld(path string) bool {
	file, err := tryAcquireDaemonLock(path)
	if err != nil {
		return errors.Is(err, errDaemonLocked)
	}
	_ = file.Close()
	return false
}

// LockHolderPID reads the holder PID recorded in the lock file. It returns 0
// when no holder is recorded or the value is not a valid PID.
func LockHolderPID(path string) int {
	raw, err := os.ReadFile(path)
	if err != nil {
		return 0
	}
	pid, err := strconv.Atoi(strings.TrimSpace(string(raw)))
	if err != nil || pid <= 0 {
		return 0
	}
	return pid
}

// writeLockHolderPID records pid in the lock file. Best-effort diagnostics.
func writeLockHolderPID(file *os.File, pid int) error {
	if file == nil {
		return nil
	}
	if err := file.Truncate(0); err != nil {
		return fmt.Errorf("truncate daemon lock file: %w", err)
	}
	if _, err := file.WriteAt([]byte(strconv.Itoa(pid)+"\n"), 0); err != nil {
		return fmt.Errorf("write daemon lock holder pid: %w", err)
	}
	return file.Sync()
}
