// Package github reads and changes GitHub pull requests through the gh CLI.
package github

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"strings"
	"sync"
	"time"
	"yishan/apps/cli/internal/apperror"
	"yishan/apps/cli/internal/platform/shellenv"
)

// Client runs the gh CLI.
type Client struct {
	// probes holds the ETags of conditional requests and the rate-limit
	// backoff shared by every probe (see probe.go).
	probes probeState
	now    func() time.Time

	// ghOnce lazily resolves the gh CLI path and environment once per Client
	// lifetime. Later calls reuse them without spawning a login shell.
	ghOnce sync.Once
	ghPath string
	ghEnv  []string
}

// NewClient builds a gh CLI client.
func NewClient() *Client {
	return &Client{
		probes: probeState{etags: make(map[string]string)},
		now:    time.Now,
	}
}

// resolveGH resolves the gh CLI binary path and environment once per Client
// lifetime using sync.Once. Every call after the first returns the cached result
// without spawning a login shell subprocess.
func (c *Client) resolveGH() (path string, env []string) {
	c.ghOnce.Do(func() {
		c.ghEnv = shellenv.ResolveEnvWithUserPath(os.Environ(), os.Getenv("SHELL"))
		c.ghPath = shellenv.ResolveExecutablePathFromEnv("gh", c.ghEnv)
	})
	return c.ghPath, c.ghEnv
}

// ghCommand runs the gh CLI in the given directory using the cached environment.
func (c *Client) ghCommand(ctx context.Context, cwd string, args ...string) (string, error) {
	ghPath, env := c.resolveGH()
	if ghPath == "" {
		return "", apperror.New(apperror.ToolUnavailable, "GitHub CLI (gh) is not installed")
	}

	cmd := exec.CommandContext(ctx, ghPath, args...)
	cmd.Dir = cwd
	cmd.Env = env
	out, err := cmd.CombinedOutput()
	if err != nil {
		if errors.Is(err, exec.ErrNotFound) {
			return "", apperror.New(apperror.ToolUnavailable, "GitHub CLI (gh) is not installed")
		}
		if failure := interruptedFailure(ctx, args); failure != nil {
			return "", failure
		}
		message := strings.TrimSpace(string(out))
		if isUnsupportedRepositoryOutput(message) {
			return "", fmt.Errorf("%w: %s", ErrUnsupportedRepository, message)
		}
		if message == "" {
			message = fmt.Sprintf("%s failed: %v", ghCommandName(args), err)
		}
		return "", apperror.New(apperror.ToolUnavailable, message)
	}
	return string(out), nil
}

// ghRun runs gh in cwd and returns its stdout and stderr apart, with the
// process error. A missing gh binary is errGHNotInstalled.
func (c *Client) ghRun(ctx context.Context, cwd string, args ...string) ([]byte, []byte, error) {
	return c.ghRunWithInput(ctx, cwd, nil, args...)
}

// ghRunWithInput is ghRun with input on gh's stdin. Secrets go in this way:
// other processes can see the arguments.
func (c *Client) ghRunWithInput(
	ctx context.Context, cwd string, input []byte, args ...string,
) ([]byte, []byte, error) {
	ghPath, env := c.resolveGH()
	if ghPath == "" {
		return nil, nil, errGHNotInstalled
	}
	cmd := exec.CommandContext(ctx, ghPath, args...)
	cmd.Dir = cwd
	cmd.Env = env
	if input != nil {
		cmd.Stdin = bytes.NewReader(input)
	}
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	err := cmd.Run()
	if errors.Is(err, exec.ErrNotFound) {
		return nil, nil, errGHNotInstalled
	}
	if err != nil {
		if failure := interruptedFailure(ctx, args); failure != nil {
			return stdout.Bytes(), nil, failure
		}
	}
	return stdout.Bytes(), stderr.Bytes(), err
}

// interruptedFailure explains a gh run its context ended: past the deadline,
// gh got no answer from GitHub in time, which is a network failure (a VPN or
// proxy the daemon does not use, most often). Nil while ctx is live.
func interruptedFailure(ctx context.Context, args []string) error {
	switch err := ctx.Err(); {
	case errors.Is(err, context.DeadlineExceeded):
		message := ghCommandName(args) + " got no answer from GitHub in time; check the network or proxy"
		return &Failure{Kind: FailureNetwork, Message: message}
	case err != nil:
		return fmt.Errorf("%s: %w", ghCommandName(args), err)
	default:
		return nil
	}
}

// ghCommandName names a gh run in messages by its command and subcommand,
// such as "gh repo view", leaving out flags and their values.
func ghCommandName(args []string) string {
	name := []string{"gh"}
	for _, arg := range args {
		if len(name) == 3 || strings.HasPrefix(arg, "-") {
			break
		}
		name = append(name, arg)
	}
	return strings.Join(name, " ")
}

// ghJSON runs gh and JSON-decodes the output into target.
func (c *Client) ghJSON(ctx context.Context, cwd string, target any, args ...string) error {
	out, err := c.ghCommand(ctx, cwd, args...)
	if err != nil {
		return err
	}
	if err := json.Unmarshal([]byte(out), target); err != nil {
		return apperror.New(apperror.ToolUnavailable, "failed to parse gh output")
	}
	return nil
}
