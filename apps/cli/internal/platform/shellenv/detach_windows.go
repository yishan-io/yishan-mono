//go:build windows

package shellenv

import "os/exec"

// DetachFromTerminal does nothing on Windows, which has no controlling terminal.
func DetachFromTerminal(*exec.Cmd) {}
