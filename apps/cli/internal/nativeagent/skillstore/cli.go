package skillstore

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"strings"

	"yishan/apps/cli/internal/platform/shellenv"
)

// runSkillsCLI runs `npx --yes skills <args...>` in the user's login-shell
// environment and reports a failure with the command's output.
func runSkillsCLI(ctx context.Context, args ...string) error {
	env := shellenv.ResolveEnvWithUserPath(shellenv.MergeLoginShellEnv(os.Environ()), os.Getenv("SHELL"))
	// A daemon started from the desktop has a minimal PATH, so npx (nvm,
	// Homebrew, ...) is looked up in the login shell's PATH.
	npx := shellenv.ResolveExecutablePathFromEnv("npx", env)
	if npx == "" {
		resolved, err := exec.LookPath("npx")
		if err != nil {
			return fmt.Errorf("npx is not installed: %w", err)
		}
		npx = resolved
	}
	cmd := exec.CommandContext(ctx, npx, append([]string{"--yes", "skills"}, args...)...)
	cmd.Env = env
	output, err := cmd.CombinedOutput()
	if err != nil {
		return fmt.Errorf("skills %s: %w: %s", strings.Join(args, " "), err, strings.TrimSpace(string(output)))
	}
	return nil
}
