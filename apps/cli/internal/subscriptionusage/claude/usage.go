package claude

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"strings"
	"time"

	"github.com/rs/zerolog/log"

	"yishan/apps/cli/internal/subscriptionusage"
)

// usageTimeout bounds one `claude -p /usage`; it takes about two seconds.
const usageTimeout = 30 * time.Second

// usageArgs run Claude Code's /usage as a local command: it calls no
// model, so it costs no usage. The session is not saved, so it stays out of
// the recent sessions, and hooks are off, so it reaches no hook (Yishan's
// own included).
var usageArgs = []string{
	"-p", "/usage", "--output-format", "json", "--no-session-persistence",
	"--settings", `{"disableAllHooks":true}`,
}

// Command locates the real claude binary, not the Yishan wrapper, and
// the environment to run it in. ok is false when Claude Code is not installed.
type Command func() (binary string, env []string, ok bool)

// usagePoller asks Claude Code for the account's usage, so Claude
// Code's sign-in never leaves Claude Code.
type usagePoller struct {
	command Command
	// run runs the binary and returns its standard output.
	run func(ctx context.Context, binary string, args, env []string) ([]byte, error)
}

func NewUsagePoller(command Command) subscriptionusage.Poller {
	return &usagePoller{command: command, run: runCommand}
}

// usageResult is the part of `claude -p --output-format json` this reads.
type usageResult struct {
	IsError bool   `json:"is_error"`
	Result  string `json:"result"`
}

func (p *usagePoller) Poll(ctx context.Context, now time.Time) subscriptionusage.Reading {
	reading := subscriptionusage.Reading{
		Family: subscriptionusage.FamilyAnthropic,
		Source: subscriptionusage.SourceClaudeUsageCommand,
		At:     now,
	}
	binary, env, ok := p.command()
	if !ok {
		reading.Status, reading.Message = subscriptionusage.StatusUnavailable, "Claude Code is not installed"
		return reading
	}
	ctx, cancel := context.WithTimeout(ctx, usageTimeout)
	defer cancel()
	output, err := p.run(ctx, binary, usageArgs, env)
	if err != nil {
		reading.Status, reading.Message = subscriptionusage.StatusFailed, fmt.Sprintf("claude /usage: %v", err)
		return reading
	}
	reading = readUsageOutput(output, reading)
	if reading.Status == subscriptionusage.StatusOK {
		reading.Plan = p.plan(ctx, binary, env)
	}
	return reading
}

// readUsageOutput fills reading from /usage's JSON output.
func readUsageOutput(output []byte, reading subscriptionusage.Reading) subscriptionusage.Reading {
	var result usageResult
	if err := json.Unmarshal(output, &result); err != nil {
		reading.Status, reading.Message = subscriptionusage.StatusFailed, "claude /usage printed no JSON result"
		return reading
	}
	if result.IsError {
		reading.Status, reading.Message = subscriptionusage.StatusFailed, firstLine(result.Result)
		return reading
	}
	windows, unread := parseUsageText(result.Result, reading.At)
	if len(unread) > 0 {
		log.Warn().Strs("lines", unread).Msg("subscription usage: claude /usage printed windows that could not be read")
	}
	// Partial keeps the windows that other sources read and this text lost.
	reading.Windows, reading.Partial = windows, len(unread) > 0
	switch {
	case len(reading.Windows) > 0:
		reading.Status = subscriptionusage.StatusOK
	case strings.Contains(result.Result, "subscription"):
		reading.Status = subscriptionusage.StatusFailed
		reading.Message = "claude /usage printed usage this version cannot read"
	default: // signed out or on an API key: no subscription limits to show
		reading.Status, reading.Message = subscriptionusage.StatusUnavailable, firstLine(result.Result)
	}
	return reading
}

func runCommand(ctx context.Context, binary string, args, env []string) ([]byte, error) {
	cmd := exec.CommandContext(ctx, binary, args...)
	cmd.Env = env
	cmd.Dir = os.TempDir() // no project's .claude settings apply
	output, err := cmd.Output()
	if err != nil {
		var exitErr *exec.ExitError
		if errors.As(err, &exitErr) && len(exitErr.Stderr) > 0 {
			return nil, fmt.Errorf("%w: %s", err, firstLine(string(exitErr.Stderr)))
		}
		return nil, err
	}
	return output, nil
}
