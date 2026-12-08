package daemonctl

import (
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"strconv"
	"time"

	"github.com/rs/zerolog/log"

	daemonruntime "yishan/apps/cli/internal/daemon/runtime"
)

const (
	// DefaultReadyTimeout bounds how long start and restart wait for a spawned
	// daemon to serve /healthz. A first boot after a reboot or an upgrade can
	// spend up to 10s reading the login shell's PATH alone.
	DefaultReadyTimeout = 30 * time.Second

	readyPollInterval = 200 * time.Millisecond
)

var (
	// errChildExited reports that the daemon this call spawned exited before
	// it became ready, typically because another daemon holds the lock.
	errChildExited = errors.New("daemon process exited before it became ready")
	// errReadyTimeout reports that the spawned daemon is still running but did
	// not become ready in time. It is left running: it is not ours to kill.
	errReadyTimeout = errors.New("daemon process did not become ready in time")
)

// daemonChild is a daemon process this CLI spawned. A goroutine waits on it,
// so an exited child is reaped at once instead of lingering as a zombie that
// kill(pid, 0) still reports as running.
type daemonChild struct {
	pid    int
	exited <-chan struct{}
}

// watchChild starts reaping the child with the given wait function, which
// blocks until the child exits. The goroutine ends when the child exits, or
// with the CLI process, whichever comes first.
func watchChild(pid int, wait func() error) *daemonChild {
	exited := make(chan struct{})
	go func() {
		defer close(exited)
		// Only the exit matters; the status of a detached daemon is not used.
		_ = wait()
	}()
	return &daemonChild{pid: pid, exited: exited}
}

// spawnAndWait spawns a detached daemon and waits for it to become ready.
func spawnAndWait(cfg StartConfig, statePath string, timeout time.Duration) (daemonruntime.State, error) {
	child, err := spawnDaemon(cfg)
	if err != nil {
		return daemonruntime.State{}, err
	}
	return waitForChildReady(statePath, child, timeout)
}

// waitForChildReady waits until a healthy daemon is recorded in the state
// file. It returns errChildExited as soon as the child exits without one, and
// errReadyTimeout when the child is still running at the deadline.
func waitForChildReady(
	statePath string,
	child *daemonChild,
	timeout time.Duration,
) (daemonruntime.State, error) {
	deadline := time.Now().Add(timeout)
	ticker := time.NewTicker(readyPollInterval)
	defer ticker.Stop()
	for {
		if state, ok := readyState(statePath); ok {
			return state, nil
		}
		select {
		case <-child.exited:
			// Another daemon may have become ready while the child lost the lock.
			if state, ok := readyState(statePath); ok {
				return state, nil
			}
			return daemonruntime.State{}, fmt.Errorf("daemon process %d: %w", child.pid, errChildExited)
		case <-ticker.C:
		}
		if !time.Now().Before(deadline) {
			return daemonruntime.State{}, fmt.Errorf(
				"daemon process %d after %s: %w; see the daemon log",
				child.pid, timeout, errReadyTimeout,
			)
		}
	}
}

// readyState returns the recorded daemon state when its process is alive and
// answers /healthz.
func readyState(statePath string) (daemonruntime.State, bool) {
	state, err := daemonruntime.LoadState(statePath)
	if err != nil || !daemonruntime.IsProcessRunning(state.PID) {
		return daemonruntime.State{}, false
	}
	return state, ProbeHealth(state, daemonStartProbeTimeout)
}

// spawnDaemon starts `yishan daemon run` as a detached process and watches
// it for exit.
func spawnDaemon(cfg StartConfig) (*daemonChild, error) {
	executable, err := os.Executable()
	if err != nil {
		return nil, fmt.Errorf("resolve current executable: %w", err)
	}

	command := exec.Command(executable, daemonRunArgs(cfg)...)
	command.Env = append(os.Environ(), daemonruntime.DetachedEnvKey+"=1")
	devNull, err := os.OpenFile(os.DevNull, os.O_WRONLY, 0)
	if err != nil {
		return nil, fmt.Errorf("open %s for daemon stdio: %w", os.DevNull, err)
	}
	defer func() {
		if closeErr := devNull.Close(); closeErr != nil {
			log.Warn().Err(closeErr).Msg("failed to close /dev/null handle")
		}
	}()
	command.Stdout = devNull
	if cfg.Stdout != nil {
		command.Stdout = cfg.Stdout
	}
	stderrFile := openDaemonStderr(cfg)
	if stderrFile != nil {
		defer stderrFile.Close()
	}
	command.Stderr = daemonStderr(cfg, stderrFile, devNull)
	command.SysProcAttr = sysProcAttr()

	if err := command.Start(); err != nil {
		return nil, fmt.Errorf("start daemon process: %w", err)
	}
	return watchChild(command.Process.Pid, command.Wait), nil
}

func daemonRunArgs(cfg StartConfig) []string {
	args := []string{"daemon", "run"}
	args = append(args, "--host", cfg.Host)
	args = append(args, "--port", strconv.Itoa(cfg.Port))
	args = append(args, "--relay-enabled="+strconv.FormatBool(cfg.RelayEnabled))
	if cfg.RelayURL != "" {
		args = append(args, "--relay-url", cfg.RelayURL)
	}
	if cfg.ConfigPath != "" {
		args = append(args, "--config", cfg.ConfigPath)
	}
	if cfg.LogLevel != "" {
		args = append(args, "--log-level", cfg.LogLevel)
	}
	// Pass --log-file only when the caller explicitly configured it. The
	// detached process still receives LogFile as its initial stderr destination,
	// but resolving the default itself lets it switch structured logs to the
	// active account after bootstrap.
	if cfg.HasCustomLogFile && cfg.LogFile != "" {
		args = append(args, "--log-file", cfg.LogFile)
	}
	return args
}

// openDaemonStderr opens the log file for the daemon's stderr when no stderr
// writer was given, so that Go runtime panics and other unrecoverable crashes
// are captured rather than silently dropped into /dev/null. The daemon writes
// structured JSON to the log file via zerolog, but the Go runtime writes plain
// text panic stacks directly to os.Stderr. It returns nil when not used.
func openDaemonStderr(cfg StartConfig) *os.File {
	if cfg.Stderr != nil || cfg.LogFile == "" {
		return nil
	}
	file, err := os.OpenFile(cfg.LogFile, os.O_WRONLY|os.O_CREATE|os.O_APPEND, 0o600)
	if err != nil {
		return nil
	}
	return file
}

func daemonStderr(cfg StartConfig, logFile, devNull *os.File) io.Writer {
	switch {
	case cfg.Stderr != nil:
		return cfg.Stderr
	case logFile != nil:
		return logFile
	default:
		return devNull
	}
}
