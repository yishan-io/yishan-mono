//go:build windows

package lsp

import (
	"os/exec"
	"strconv"
)

// isolateProcess has nothing to set up on Windows; taskkill finds the tree.
func isolateProcess(*exec.Cmd) {}

// killProcessTree kills the server and the processes it started.
func killProcessTree(cmd *exec.Cmd) {
	if cmd.Process == nil {
		return
	}
	if err := exec.Command("taskkill", "/T", "/F", "/PID", strconv.Itoa(cmd.Process.Pid)).Run(); err != nil {
		_ = cmd.Process.Kill()
	}
}
