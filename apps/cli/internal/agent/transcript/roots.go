package transcript

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"yishan/apps/cli/internal/agent/pi/home"
)

// ClaudeRoots returns the directories Claude Code writes .jsonl transcripts to.
func ClaudeRoots() ([]string, error) {
	homeDir, err := os.UserHomeDir()
	if err != nil {
		return nil, fmt.Errorf("resolve user home dir: %w", err)
	}
	return []string{
		filepath.Join(homeDir, ".claude", "projects"),
		filepath.Join(homeDir, ".claude", "transcripts"),
	}, nil
}

// OpenCodeDataDir returns the directory holding OpenCode's SQLite databases.
func OpenCodeDataDir() (string, error) {
	if envDBPath := strings.TrimSpace(os.Getenv("OPENCODE_DB")); envDBPath != "" {
		return filepath.Dir(envDBPath), nil
	}
	if xdgDataHome := strings.TrimSpace(os.Getenv("XDG_DATA_HOME")); xdgDataHome != "" {
		return filepath.Join(xdgDataHome, "opencode"), nil
	}
	homeDir, err := os.UserHomeDir()
	if err != nil {
		return "", fmt.Errorf("resolve user home dir: %w", err)
	}
	return filepath.Join(homeDir, ".local", "share", "opencode"), nil
}

// PiSessionRoots returns the yishan-managed pi session root and the standalone
// pi CLI root (~/.pi/agent/sessions), in that order.
func PiSessionRoots() (managed, standalone string, err error) {
	managed, err = home.ManagedPiSessionsDir()
	if err != nil {
		return "", "", fmt.Errorf("resolve managed pi session root: %w", err)
	}
	homeDir, err := os.UserHomeDir()
	if err != nil {
		return "", "", fmt.Errorf("resolve user home dir: %w", err)
	}
	return managed, filepath.Join(homeDir, ".pi", "agent", "sessions"), nil
}
