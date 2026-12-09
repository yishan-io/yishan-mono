//go:build !windows

package shellenv

import (
	"os/exec"
	"syscall"
)

// DetachFromTerminal starts cmd in a new session with no controlling terminal.
// An interactive shell (-i) that has a terminal makes its own process group
// the terminal's foreground group, and leaves it pointing at a dead group when
// it is killed, so Ctrl+C in that terminal no longer reaches anything.
func DetachFromTerminal(cmd *exec.Cmd) {
	if cmd.SysProcAttr == nil {
		cmd.SysProcAttr = &syscall.SysProcAttr{}
	}
	cmd.SysProcAttr.Setsid = true
}
