package claude

import (
	"os"
	"path/filepath"
)

// configDirEnvKey moves Claude Code's user config directory.
const configDirEnvKey = "CLAUDE_CONFIG_DIR"

// ConfigDir is Claude Code's user config directory: $CLAUDE_CONFIG_DIR, else
// ~/.claude, else empty when there is no home.
func ConfigDir() string {
	if dir := os.Getenv(configDirEnvKey); dir != "" {
		return dir
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return ""
	}
	return filepath.Join(home, ".claude")
}
