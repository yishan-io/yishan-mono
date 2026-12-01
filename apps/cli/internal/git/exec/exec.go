package exec

import (
	"context"
	"errors"
	"os"
	"os/exec"
	"strings"
	"sync"

	"yishan/apps/cli/internal/apperror"
	"yishan/apps/cli/internal/platform/shellenv"
)

type Runner struct {
	path string
	env  []string
}

var (
	defaultRunnerOnce sync.Once
	defaultRunner     Runner
)

func New(baseEnv []string, shell string) Runner {
	env := shellenv.ResolveEnvWithUserPath(baseEnv, shell)
	path := shellenv.ResolveExecutablePathFromEnv("git", env)
	return Runner{path: path, env: env}
}

func (r Runner) Available() bool {
	return strings.TrimSpace(r.path) != ""
}

func (r Runner) Command(args ...string) (*exec.Cmd, bool) {
	if !r.Available() {
		return nil, false
	}
	command := exec.Command(r.path, args...)
	command.Env = r.env
	return command, true
}

func (r Runner) CommandContext(ctx context.Context, args ...string) (*exec.Cmd, bool) {
	if !r.Available() {
		return nil, false
	}
	command := exec.CommandContext(ctx, r.path, args...)
	command.Env = r.env
	return command, true
}

func DefaultRunner() Runner {
	defaultRunnerOnce.Do(func() {
		defaultRunner = New(os.Environ(), os.Getenv("SHELL"))
	})
	return defaultRunner
}

func (r Runner) Run(ctx context.Context, cwd string, args ...string) ([]byte, error, bool) {
	command, ok := r.CommandContext(ctx, append([]string{"-C", cwd}, args...)...)
	if !ok {
		return nil, nil, false
	}
	output, err := command.Output()
	return output, err, true
}

func (r Runner) RunCombined(ctx context.Context, cwd string, args ...string) ([]byte, error, bool) {
	command, ok := r.CommandContext(ctx, append([]string{"-C", cwd}, args...)...)
	if !ok {
		return nil, nil, false
	}
	output, err := command.CombinedOutput()
	return output, err, true
}

func SplitNonEmptyLines(input string) []string {
	out := make([]string, 0)
	for line := range strings.SplitSeq(input, "\n") {
		line = strings.TrimSpace(line)
		if line != "" {
			out = append(out, line)
		}
	}
	return out
}

func CoalesceNonEmpty(values ...string) string {
	for _, value := range values {
		trimmed := strings.TrimSpace(value)
		if trimmed != "" {
			return trimmed
		}
	}
	return ""
}

// Output runs git in cwd and returns its stdout. A missing git binary or a
// failed command becomes an apperror.ToolUnavailable carrying git's stderr.
func Output(ctx context.Context, cwd string, args ...string) (string, error) {
	out, err, ok := DefaultRunner().Run(ctx, cwd, args...)
	if !ok {
		return "", apperror.New(apperror.ToolUnavailable, "git is not installed")
	}
	if err != nil {
		var exitErr *exec.ExitError
		if errors.As(err, &exitErr) {
			return "", apperror.New(apperror.ToolUnavailable, strings.TrimSpace(string(exitErr.Stderr)))
		}
		return "", err
	}
	return string(out), nil
}

// CombinedOutput runs git in cwd and returns stdout and stderr together; on
// failure that combined output becomes the apperror.ToolUnavailable message.
func CombinedOutput(ctx context.Context, cwd string, args ...string) (string, error) {
	out, err, ok := DefaultRunner().RunCombined(ctx, cwd, args...)
	if !ok {
		return "", apperror.New(apperror.ToolUnavailable, "git is not installed")
	}
	if err != nil {
		return "", apperror.New(apperror.ToolUnavailable, strings.TrimSpace(string(out)))
	}
	return string(out), nil
}
