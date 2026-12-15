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
	"yishan/apps/cli/internal/sandbox"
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
	// Prepare wraps a command in the sandbox the user chose; nil runs it as
	// it is.
	Prepare func(ctx context.Context, cmd agentcmd.Resolved, workDir string) (sandbox.Command, error)
}

// Run runs req's agent in workDir and returns what it printed.
func (r Runner) Run(ctx context.Context, req agentcmd.Request, workDir string) (string, error) {
	cmd, err := agentcmd.Resolve(req, agentcmd.LoginEnv())
	if err != nil {
		if r.Scheduled {
			return "", err
		}
		if errors.Is(err, agentcmd.ErrBinaryNotFound) {
			return "", fmt.Errorf("%w: %s", ErrAgentNotFound, req.AgentKind)
		}
		return "", fmt.Errorf("run %s: %w", req.AgentKind, err)
	}
	return r.runResolved(ctx, cmd, workDir)
}

func (r Runner) runResolved(ctx context.Context, cmd agentcmd.Resolved, workDir string) (string, error) {
	if r.Timeout > 0 {
		var cancel context.CancelFunc
		ctx, cancel = context.WithTimeout(ctx, r.Timeout)
		defer cancel()
	}

	command := sandbox.Command{Binary: cmd.ResolvedBinary, Args: cmd.Args}
	if r.Prepare != nil {
		prepared, err := r.Prepare(ctx, cmd, workDir)
		if err != nil {
			return "", fmt.Errorf("run %s: %w", cmd.ResolvedBinary, err)
		}
		defer prepared.Release()
		command = prepared
	}

	proc := exec.CommandContext(ctx, command.Binary, command.Args...)
	proc.Dir = workDir
	if r.Scheduled {
		proc.Env = agentenv.AutomationRun(cmd.Env, r.DaemonWSEndpoint)
	} else {
		proc.Env = agentenv.OverrideDaemonWSEndpoint(append(cmd.Env, cmd.ExtraEnv...), r.DaemonWSEndpoint)
	}
	proc.Env = append(proc.Env, command.Env...)
	var stdout, stderr bytes.Buffer
	proc.Stdout, proc.Stderr = &stdout, &stderr
	err := proc.Run()
	if r.Scheduled {
		if command.Notice != "" {
			stderr.WriteString("\n" + command.Notice)
		}
		// Nobody can allow a folder while a job runs, so it lists them.
		if blocked := command.BlockedWrites(ctx); blocked != "" {
			stderr.WriteString("\n" + blocked)
		}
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
