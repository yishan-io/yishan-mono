package claudesettings

import (
	"encoding/json"
	"os"
	"path/filepath"
	"runtime"
)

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
		if enabled := readSettings(path).Sandbox.Enabled; enabled != nil {
			return *enabled
		}
	}
	return false
}

// settingsFile is what Yishan reads of a Claude Code settings file.
type settingsFile struct {
	Sandbox struct {
		Enabled *bool `json:"enabled"`
	} `json:"sandbox"`
	Env map[string]any `json:"env"`
}

// readSettings returns an empty value for a file that cannot be read.
func readSettings(path string) settingsFile {
	raw, err := os.ReadFile(path)
	if err != nil {
		return settingsFile{}
	}
	var file settingsFile
	if json.Unmarshal(raw, &file) != nil {
		return settingsFile{}
	}
	return file
}

// managedSettingsFile is where an organization puts Claude Code's settings.
func managedSettingsFile() string {
	if runtime.GOOS == "darwin" {
		return "/Library/Application Support/ClaudeCode/managed-settings.json"
	}
	return "/etc/claude-code/managed-settings.json"
}
