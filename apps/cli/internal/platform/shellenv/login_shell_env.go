package shellenv

import (
	"context"
	"os/exec"
	"runtime"
	"strings"
)

// ReadLoginShellEnv returns the environment of the user's login shell, started
// now, or nil when it cannot be read: on Windows, without a shell, or past
// the timeout. The shell's files may print before env runs, so a NUL printed
// first marks where env's output starts.
func ReadLoginShellEnv(shellCommand string) []string {
	if runtime.GOOS == "windows" {
		return nil
	}
	shellPath := ResolveUserShell(shellCommand)
	ctx, cancel := context.WithTimeout(context.Background(), loginShellPathTimeout)
	defer cancel()
	command := exec.CommandContext(ctx, shellPath, "-lic", `printf '\0'; env -0`)
	DetachFromTerminal(command)
	output, err := command.Output()
	if err != nil {
		return nil
	}
	_, envOutput, found := strings.Cut(string(output), "\x00")
	if !found {
		return nil
	}
	var env []string
	for entry := range strings.SplitSeq(envOutput, "\x00") {
		if strings.Contains(entry, "=") {
			env = append(env, entry)
		}
	}
	return env
}
