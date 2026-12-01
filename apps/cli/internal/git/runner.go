package git

import (
	"context"
	"errors"
	"os/exec"
	"strings"

	"yishan/apps/cli/internal/apperror"
	gitexec "yishan/apps/cli/internal/git/exec"
)

// CommandRunner creates context-bound Git commands; false means Git is unavailable.
// Client owns arguments, stdin, execution, and output interpretation.
type CommandRunner interface {
	CommandContext(context.Context, ...string) (*exec.Cmd, bool)
}

func (c *Client) commandRunner() CommandRunner {
	if c != nil && c.runner != nil {
		return c.runner
	}
	return gitexec.DefaultRunner()
}

// runReadCommand accepts exit 1 only for the native check-ignore protocol.
func (c *Client) runReadCommand(
	ctx context.Context,
	root, stdin string,
	allowNoMatch bool,
	args ...string,
) (string, error) {
	if err := ctx.Err(); err != nil {
		return "", err
	}
	cmd, isAvailable := c.commandRunner().CommandContext(ctx, append([]string{"-C", root}, args...)...)
	if err := ctx.Err(); err != nil {
		return "", err
	}
	if !isAvailable || cmd == nil {
		return "", apperror.New(apperror.ToolUnavailable, "git is not installed")
	}
	cmd.Stdin = strings.NewReader(stdin)
	out, err := cmd.Output()
	if contextErr := ctx.Err(); contextErr != nil {
		return "", contextErr
	}
	if err == nil {
		return string(out), nil
	}
	var exitErr *exec.ExitError
	if errors.As(err, &exitErr) {
		if allowNoMatch && exitErr.ExitCode() == 1 {
			return string(out), nil
		}
		return "", apperror.New(apperror.ToolUnavailable, strings.TrimSpace(string(exitErr.Stderr)))
	}
	return "", apperror.New(apperror.ToolUnavailable, err.Error())
}
