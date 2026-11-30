// Package run executes one non-interactive agent prompt and captures its output.
package run

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"os/exec"
	"strings"
	"time"

	agentcmd "yishan/apps/cli/internal/agent/command"
	agentenv "yishan/apps/cli/internal/agent/env"
)

// ErrAgentNotFound reports a missing executable to summarization callers.
var ErrAgentNotFound = errors.New("agent binary not found")

const maxAgentFailureDetailChars = 500

// Runner configures a single agent invocation. A zero timeout uses the caller's deadline.
type Runner struct {
	DaemonWSEndpoint string
	Timeout          time.Duration
	// Scheduled clears hook context and returns both output streams in the job log.
	Scheduled bool
}

func (r Runner) Run(ctx context.Context, agentKind, model, prompt, workDir string) (string, error) {
	cmd, err := agentcmd.ResolveCommand(agentKind, prompt, model, false)
	if err != nil {
		if r.Scheduled {
			return "", err
		}
		if errors.Is(err, agentcmd.ErrBinaryNotFound) {
			return "", fmt.Errorf("%w: %s", ErrAgentNotFound, agentKind)
		}
		return "", fmt.Errorf("run %s: %w", agentKind, err)
	}
	return r.runResolved(ctx, cmd, workDir)
}

func (r Runner) runResolved(ctx context.Context, cmd agentcmd.ResolvedCommand, workDir string) (string, error) {
	env, err := agentenv.BuildAgentSubprocessEnv(cmd.Env, r.DaemonWSEndpoint)
	if err != nil {
		return "", err
	}
	if r.Timeout > 0 {
		var cancel context.CancelFunc
		ctx, cancel = context.WithTimeout(ctx, r.Timeout)
		defer cancel()
	}

	proc := exec.CommandContext(ctx, cmd.ResolvedBinary, cmd.Args...)
	proc.Dir = workDir
	if r.Scheduled {
		proc.Env = agentenv.ScheduledJobEnv(env, r.DaemonWSEndpoint)
	} else {
		proc.Env = agentenv.OverrideDaemonWSEndpointEnv(append(env, cmd.ExtraEnv...), r.DaemonWSEndpoint)
	}
	var stdout, stderr bytes.Buffer
	proc.Stdout, proc.Stderr = &stdout, &stderr
	err = proc.Run()
	if r.Scheduled {
		return scheduledResult(ctx, r.Timeout, stdout.String(), stderr.String(), err)
	}
	if err != nil {
		return stdout.String(), formatRunAgentError(cmd.ResolvedBinary, stdout.String(), stderr.String(), err)
	}
	return stdout.String(), nil
}

func scheduledResult(ctx context.Context, timeout time.Duration, stdout, stderr string, err error) (string, error) {
	if stderr != "" {
		stdout += "\n" + stderr
	}
	if err == nil {
		return stdout, nil
	}
	if ctx.Err() == context.DeadlineExceeded {
		return stdout, fmt.Errorf("agent timed out after %s", timeout)
	}
	if ctx.Err() != nil {
		return stdout, fmt.Errorf("agent execution canceled: %w", ctx.Err())
	}
	return stdout, fmt.Errorf("agent exited with error: %w", err)
}

func formatRunAgentError(binaryPath, stdoutText, stderrText string, err error) error {
	detail := buildAgentFailureDetail(stdoutText, stderrText)
	if detail == "" {
		return fmt.Errorf("run %s: %w", binaryPath, err)
	}
	return fmt.Errorf("run %s: %w: %s", binaryPath, err, detail)
}

func buildAgentFailureDetail(stdoutText, stderrText string) string {
	trimmedStdout := strings.TrimSpace(stdoutText)
	trimmedStderr := strings.TrimSpace(stderrText)

	var detail string
	switch {
	case trimmedStderr != "" && trimmedStdout != "":
		detail = fmt.Sprintf("stderr: %s; stdout: %s", trimmedStderr, trimmedStdout)
	case trimmedStderr != "":
		detail = "stderr: " + trimmedStderr
	case trimmedStdout != "":
		detail = "stdout: " + trimmedStdout
	default:
		return ""
	}

	if len(detail) > maxAgentFailureDetailChars {
		return detail[:maxAgentFailureDetailChars-3] + "..."
	}
	return detail
}
