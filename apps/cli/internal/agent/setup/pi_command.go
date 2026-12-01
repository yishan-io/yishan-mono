package setup

import (
	"context"
	"fmt"
	"os/exec"
	"strings"

	"yishan/apps/cli/internal/agent/pi/home"
)

var (
	// execCommandContext is injectable so tests can stub the pi/skills CLI
	// invocations and assert args + env without running real commands.
	execCommandContext = exec.CommandContext

	// managedPiEnvBase returns the daemon environment the managed pi env is
	// derived from: the login-shell env merged with the daemon's own env, then
	// PATH-enriched (same as agentmanager when launching pi sessions) so pi and
	// npm are findable even when the daemon was launched from a GUI context
	// with a minimal PATH. It is a var so tests can substitute a controlled
	// environment without spawning a login shell.
	managedPiEnvBase = home.DefaultManagedPiEnvBase
)

func runPiCommand(ctx context.Context, args ...string) error {
	cmd, err := newPiCommand(ctx, args...)
	if err != nil {
		return err
	}
	output, err := cmd.CombinedOutput()
	if err != nil {
		return fmt.Errorf("pi %s failed: %w: %s", strings.Join(args, " "), err, strings.TrimSpace(string(output)))
	}
	return nil
}

func newPiCommand(ctx context.Context, args ...string) (*exec.Cmd, error) {
	env, err := managedPiEnv()
	if err != nil {
		return nil, err
	}
	// Resolve pi against the env's PATH before exec. exec.Command resolves a
	// bare name against the current process's own PATH (Go 1.19+ caches the
	// LookPath result in Cmd.Err at construction time), and GUI-launched
	// daemons run with a minimal PATH — without the explicit resolution the
	// extension install/update/remove commands fail with "executable file not
	// found in $PATH".
	piPath := home.ResolveManagedBinary("pi", env)
	if piPath == "" {
		return nil, fmt.Errorf("pi executable not found in resolved PATH")
	}
	cmd := execCommandContext(ctx, piPath, args...)
	cmd.Env = env
	return cmd, nil
}

func managedPiEnv() ([]string, error) {
	return home.WithManagedPi(managedPiEnvBase())
}
