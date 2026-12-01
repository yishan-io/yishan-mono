package hooks

import (
	"fmt"
	"path/filepath"
)

const (
	claudeManagedCommandMarker = "YISHAN_MANAGED_HOOK=claude"
)

type claudeCommand struct {
	Type    string `json:"type"`
	Command string `json:"command"`
	Timeout *int   `json:"timeout,omitempty"`
}

type claudeDefinition struct {
	Matcher string          `json:"matcher,omitempty"`
	Hooks   []claudeCommand `json:"hooks,omitempty"`
}

type claudeInstaller struct{}

func (claudeInstaller) Install(ctx installContext) error {
	return ensureClaudeHookSettings(ctx.notifyScriptPath, ctx.homeDir, ctx.goos)
}

func ensureClaudeHookSettings(notifyScriptPath string, homeDir string, goos string) error {
	settingsPath := filepath.Join(homeDir, ".claude", "settings.json")
	settings, err := readJSONObject(settingsPath)
	if err != nil {
		return fmt.Errorf("read Claude settings: %w", err)
	}

	hooksValue, ok := settings["hooks"].(map[string]any)
	if !ok {
		hooksValue = map[string]any{}
		settings["hooks"] = hooksValue
	}

	for _, event := range buildManagedClaudeEvents(notifyScriptPath, goos) {
		currentDefinitions, _ := hooksValue[event.name].([]any)
		filteredDefinitions := make([]any, 0, len(currentDefinitions)+1)
		for _, definition := range currentDefinitions {
			cleaned, keep := removeManagedHookCommands(definition, claudeManagedCommandMarker)
			if keep {
				filteredDefinitions = append(filteredDefinitions, cleaned)
			}
		}
		filteredDefinitions = append(filteredDefinitions, event.definition)
		hooksValue[event.name] = filteredDefinitions
	}

	return writeJSONObject(settingsPath, settings)
}

func buildManagedClaudeEvents(notifyScriptPath string, goos string) []struct {
	name       string
	definition claudeDefinition
} {
	return []struct {
		name       string
		definition claudeDefinition
	}{
		{
			name: "UserPromptSubmit",
			definition: claudeDefinition{
				Hooks: []claudeCommand{
					{Type: "command", Command: buildClaudeManagedCommand(notifyScriptPath, goos, "UserPromptSubmit")},
				},
			},
		},
		{
			name: "Stop",
			definition: claudeDefinition{
				Hooks: []claudeCommand{
					{Type: "command", Command: buildClaudeManagedCommand(notifyScriptPath, goos, "Stop")},
				},
			},
		},
		{
			name: "PostToolUse",
			definition: claudeDefinition{
				Matcher: "*",
				Hooks: []claudeCommand{
					{Type: "command", Command: buildClaudeManagedCommand(notifyScriptPath, goos, "PostToolUse")},
				},
			},
		},
		{
			name: "PostToolUseFailure",
			definition: claudeDefinition{
				Matcher: "*",
				Hooks: []claudeCommand{
					{Type: "command", Command: buildClaudeManagedCommand(notifyScriptPath, goos, "PostToolUseFailure")},
				},
			},
		},
		{
			name: "PermissionRequest",
			definition: claudeDefinition{
				Matcher: "*",
				Hooks: []claudeCommand{
					{Type: "command", Command: buildClaudeManagedCommand(notifyScriptPath, goos, "PermissionRequest")},
				},
			},
		},
	}
}

func buildClaudeManagedCommand(notifyScriptPath string, goos string, eventName string) string {
	if goos == "windows" {
		return claudeManagedCommandMarker + " powershell.exe -NoProfile -ExecutionPolicy Bypass " +
			"-File " + quotePowerShellPath(
			notifyScriptPath,
		) + " --agent claude --event " + eventName
	}
	return claudeManagedCommandMarker + " bash " + quoteShellPath(
		notifyScriptPath,
	) + " --agent claude --event " + eventName
}

func (claudeInstaller) Remove(ctx installContext) error {
	return removeManagedCommandsFromConfig(
		filepath.Join(ctx.homeDir, ".claude", "settings.json"),
		[]string{"UserPromptSubmit", "Stop", "PostToolUse", "PostToolUseFailure", "PermissionRequest"},
		claudeManagedCommandMarker,
	)
}
