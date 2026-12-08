package claude

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"

	"yishan/apps/cli/internal/subscriptionusage"
)

// StatusLineCommandName is the yishan command the claude wrapper sets as
// Claude Code's status line.
const StatusLineCommandName = "claude-statusline"

const (
	// statusLineMaxInput bounds the status line input read; it is a few KB.
	statusLineMaxInput = 1 << 20
	// userStatusLineTimeout bounds the user's own status line command.
	userStatusLineTimeout = 10 * time.Second
)

// StatusLine runs one status line update of a Yishan-launched Claude Code
// session: it leaves the rate limits for the daemon, then prints the user's
// own status line, or the usage when the user has none. It never fails the
// status line: a step that fails is skipped.
type StatusLine struct {
	// FeedPath is the file the daemon reads (StatusLineFileName in the run
	// directory).
	FeedPath string
	// ClaudeConfigDir is Claude Code's user config directory, ~/.claude or
	// $CLAUDE_CONFIG_DIR, whose settings.json may name the user's own status
	// line.
	ClaudeConfigDir string
}

// Run reads Claude Code's status line input from input and writes the line
// to output.
func (s StatusLine) Run(ctx context.Context, input io.Reader, output io.Writer) {
	data, err := io.ReadAll(io.LimitReader(input, statusLineMaxInput))
	if err != nil {
		return
	}
	windows, hasLimits := parseStatusLine(data)
	if hasLimits {
		_ = writeFeed(s.FeedPath, data) // the next update tries again
	}
	if command := s.userCommand(data); command != "" {
		runUserStatusLine(ctx, command, data, output)
		return
	}
	if hasLimits {
		_, _ = fmt.Fprintln(output, formatWindows(windows)) // Claude Code reads what arrives
	}
}

// writeFeed replaces the feed file through a temporary file of this process,
// so concurrent sessions never leave a torn file.
func writeFeed(path string, data []byte) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return err
	}
	temporary := fmt.Sprintf("%s.%d.tmp", path, os.Getpid())
	if err := os.WriteFile(temporary, data, 0o600); err != nil {
		return err
	}
	if err := os.Rename(temporary, path); err != nil {
		_ = os.Remove(temporary) // best-effort cleanup; the rename error is what counts
		return err
	}
	return nil
}

// statusLineSession is the part of the status line input that locates the
// session's project.
type statusLineSession struct {
	CWD       string `json:"cwd"`
	Workspace struct {
		ProjectDir string `json:"project_dir"`
	} `json:"workspace"`
}

// userCommand is the status line command the user configured, which the
// wrapper's --settings hides: the first one in the project's local settings,
// the project's settings, then the user's settings. Empty when there is none.
func (s StatusLine) userCommand(data []byte) string {
	var session statusLineSession
	_ = json.Unmarshal(data, &session) // no project: only the user's settings apply
	project := session.Workspace.ProjectDir
	if project == "" {
		project = session.CWD
	}
	var files []string
	if project != "" {
		files = append(files, filepath.Join(project, ".claude", "settings.local.json"),
			filepath.Join(project, ".claude", "settings.json"))
	}
	if s.ClaudeConfigDir != "" {
		files = append(files, filepath.Join(s.ClaudeConfigDir, "settings.json"))
	}
	for _, file := range files {
		if command := statusLineCommandIn(file); command != "" {
			return command
		}
	}
	return ""
}

// statusLineCommandIn reads the status line command of one settings file. A
// command that is this one is skipped, so it never runs itself.
func statusLineCommandIn(file string) string {
	data, err := os.ReadFile(file)
	if err != nil {
		return ""
	}
	var settings struct {
		StatusLine *struct {
			Type    string `json:"type"`
			Command string `json:"command"`
		} `json:"statusLine"`
	}
	if json.Unmarshal(data, &settings) != nil || settings.StatusLine == nil {
		return ""
	}
	command := strings.TrimSpace(settings.StatusLine.Command)
	if settings.StatusLine.Type != "command" || strings.Contains(command, StatusLineCommandName) {
		return ""
	}
	return command
}

// runUserStatusLine runs the user's command as Claude Code would: through
// the shell, with the same input.
func runUserStatusLine(ctx context.Context, command string, input []byte, output io.Writer) {
	ctx, cancel := context.WithTimeout(ctx, userStatusLineTimeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, "/bin/sh", "-c", command)
	cmd.Stdin = bytes.NewReader(input)
	cmd.Stdout = output
	_ = cmd.Run() // its output so far is the line; its failure is the user's to see
}

// formatWindows renders the usage as a short line, such as "5h 42% · 7d 18%".
func formatWindows(windows []subscriptionusage.Window) string {
	parts := make([]string, 0, len(windows))
	for _, window := range windows {
		label := "5h"
		if window.Kind == subscriptionusage.WindowWeekly {
			label = "7d"
		}
		parts = append(parts, fmt.Sprintf("%s %d%%", label, int(math.Round(window.UsedPercent))))
	}
	return strings.Join(parts, " · ")
}
