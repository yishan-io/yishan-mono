package claudesettings

import (
	"encoding/json"
	"os"
	"path/filepath"
	"runtime"
)

// DisableOwnSandboxArgs turn Claude Code's own sandbox off for one process,
// without touching the user's files.
var DisableOwnSandboxArgs = []string{"--settings", `{"sandbox":{"enabled":false}}`}

// OwnSandboxEnabled reports whether Claude Code's own sandbox is on for a
// process in root: the first settings file that says so decides, in Claude
// Code's order. A file that cannot be read says nothing, as for Claude Code.
func OwnSandboxEnabled(configDir, root string) bool {
	for _, path := range []string{
		managedSettingsFile(),
		filepath.Join(root, ".claude", "settings.local.json"),
		filepath.Join(root, ".claude", "settings.json"),
		filepath.Join(configDir, "settings.json"),
	} {
		raw, err := os.ReadFile(path)
		if err != nil {
			continue
		}
		var file struct {
			Sandbox struct {
				Enabled *bool `json:"enabled"`
			} `json:"sandbox"`
		}
		if json.Unmarshal(raw, &file) == nil && file.Sandbox.Enabled != nil {
			return *file.Sandbox.Enabled
		}
	}
	return false
}

// managedSettingsFile is where an organization puts Claude Code's settings.
func managedSettingsFile() string {
	if runtime.GOOS == "darwin" {
		return "/Library/Application Support/ClaudeCode/managed-settings.json"
	}
	return "/etc/claude-code/managed-settings.json"
}
