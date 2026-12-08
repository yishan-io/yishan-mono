//go:build !windows

package daemonctl

import (
	"errors"
	"os"
	"os/exec"
	"testing"
	"time"

	daemonruntime "yishan/apps/cli/internal/daemon/runtime"
)

const exitHelperEnv = "YISHAN_DAEMON_EXIT_HELPER"

// A watched child that exits is reaped: it is not left as a zombie that
// kill(pid, 0) reports as running, and the ready wait notices it at once.
func TestWatchChildReapsExitedChild(t *testing.T) {
	statePath := useTestHome(t)
	exe, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	cmd := exec.Command(exe, "-test.run=TestExitHelperProcess")
	cmd.Env = append(os.Environ(), exitHelperEnv+"=1")
	if err := cmd.Start(); err != nil {
		t.Fatalf("start helper: %v", err)
	}
	child := watchChild(cmd.Process.Pid, cmd.Wait)

	began := time.Now()
	_, err = waitForChildReady(statePath, child, DefaultReadyTimeout)
	if !errors.Is(err, errChildExited) {
		t.Fatalf("err = %v, want errChildExited", err)
	}
	if elapsed := time.Since(began); elapsed > 5*time.Second {
		t.Fatalf("took %s to notice the exited child", elapsed)
	}
	if daemonruntime.IsProcessRunning(child.pid) {
		t.Fatalf("exited child %d still reported as running", child.pid)
	}
}

// TestExitHelperProcess is not a real test: it is re-executed as the child
// above and exits at once, as a daemon that loses the lock does.
func TestExitHelperProcess(t *testing.T) {
	if os.Getenv(exitHelperEnv) != "1" {
		return
	}
	os.Exit(1)
}
