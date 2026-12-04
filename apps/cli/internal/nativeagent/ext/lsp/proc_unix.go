//go:build !windows

package lsp

import (
	"os/exec"
	"syscall"
)

// isolateProcess puts the server in its own process group, so that killing the
// group also stops the helpers it started.
func isolateProcess(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}
}

// killProcessTree kills the server and every process in its group.
func killProcessTree(cmd *exec.Cmd) {
	if cmd.Process != nil {
		_ = syscall.Kill(-cmd.Process.Pid, syscall.SIGKILL)
	}
}
