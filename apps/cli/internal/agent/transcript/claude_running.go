package transcript

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// RunningClaudeSessions returns the process of each Claude Code session open
// on this computer, by session id. Claude Code keeps one file per process in
// ~/.claude/sessions and removes it on exit; one that crashed leaves its file,
// so callers check that the process still runs. A Claude Code too old to keep
// these files yields no sessions.
func RunningClaudeSessions() (map[string]int, error) {
	homeDir, err := os.UserHomeDir()
	if err != nil {
		return nil, fmt.Errorf("resolve user home dir: %w", err)
	}
	dir := filepath.Join(homeDir, ".claude", "sessions")
	entries, err := os.ReadDir(dir)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return nil, nil
		}
		return nil, fmt.Errorf("read claude sessions dir: %w", err)
	}
	running := map[string]int{}
	for _, entry := range entries {
		if !strings.HasSuffix(entry.Name(), ".json") {
			continue
		}
		raw, err := os.ReadFile(filepath.Join(dir, entry.Name()))
		if err != nil {
			continue // the process ended meanwhile
		}
		var process struct {
			PID       int    `json:"pid"`
			SessionID string `json:"sessionId"`
		}
		if json.Unmarshal(raw, &process) == nil && process.PID > 0 && process.SessionID != "" {
			running[process.SessionID] = process.PID
		}
	}
	return running, nil
}
