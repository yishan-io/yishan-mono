package hooks

import (
	"fmt"
	"path/filepath"
)

const (
	codexManagedCommandMarker = "YISHAN_MANAGED_HOOK=codex"
)

type codexCommand struct {
	Type    string `json:"type"`
	Command string `json:"command"`
	Timeout *int   `json:"timeout,omitempty"`
}

type codexDefinition struct {
	Matcher string         `json:"matcher,omitempty"`
	Hooks   []codexCommand `json:"hooks,omitempty"`
}

type codexInstaller struct{}

func (codexInstaller) Install(ctx installContext) error {
	return ensureCodexHookSettings(ctx.notifyScriptPath, ctx.homeDir, ctx.goos)
}

func ensureCodexHookSettings(notifyScriptPath string, homeDir string, goos string) error {
	settingsPath := filepath.Join(homeDir, ".codex", "hooks.json")
	settings, err := readJSONObject(settingsPath)
	if err != nil {
		return fmt.Errorf("read Codex hooks: %w", err)
	}

	hooksValue, ok := settings["hooks"].(map[string]any)
	if !ok {
		hooksValue = map[string]any{}
		settings["hooks"] = hooksValue
	}

	for _, event := range buildManagedCodexEvents(notifyScriptPath, goos) {
		currentDefinitions, _ := hooksValue[event.name].([]any)
		filteredDefinitions := make([]any, 0, len(currentDefinitions)+1)
		for _, definition := range currentDefinitions {
			cleaned, keep := removeManagedHookCommands(definition, codexManagedCommandMarker)
			if keep {
				filteredDefinitions = append(filteredDefinitions, cleaned)
			}
		}
		filteredDefinitions = append(filteredDefinitions, event.definition)
		hooksValue[event.name] = filteredDefinitions
	}

	return writeJSONObject(settingsPath, settings)
}

func buildManagedCodexEvents(notifyScriptPath string, goos string) []struct {
	name       string
	definition codexDefinition
} {
	return []struct {
		name       string
		definition codexDefinition
	}{
		{
			name: "SessionStart",
			definition: codexDefinition{
				Hooks: []codexCommand{
					{Type: "command", Command: buildCodexManagedCommand(notifyScriptPath, goos, "SessionStart")},
				},
			},
		},
		{
			name: "UserPromptSubmit",
			definition: codexDefinition{
				Hooks: []codexCommand{
					{Type: "command", Command: buildCodexManagedCommand(notifyScriptPath, goos, "UserPromptSubmit")},
				},
			},
		},
		{
			name: "Stop",
			definition: codexDefinition{
				Hooks: []codexCommand{
					{Type: "command", Command: buildCodexManagedCommand(notifyScriptPath, goos, "Stop")},
				},
			},
		},
		{
			name: "Notification",
			definition: codexDefinition{
				Matcher: "*approval_request*",
				Hooks: []codexCommand{
					{Type: "command", Command: buildCodexManagedCommand(notifyScriptPath, goos, "PermissionRequest")},
				},
			},
		},
	}
}

func buildCodexManagedCommand(notifyScriptPath string, goos string, eventName string) string {
	if goos == "windows" {
		return codexManagedCommandMarker + " powershell.exe -NoProfile -ExecutionPolicy Bypass " +
			"-File " + quotePowerShellPath(
			notifyScriptPath,
		) + " --agent codex --event " + eventName
	}
	return codexManagedCommandMarker + " bash " + quoteShellPath(
		notifyScriptPath,
	) + " --agent codex --event " + eventName
}

func (codexInstaller) Remove(ctx installContext) error {
	return removeManagedCommandsFromConfig(
		filepath.Join(ctx.homeDir, ".codex", "hooks.json"),
		[]string{"SessionStart", "UserPromptSubmit", "Stop", "Notification"},
		codexManagedCommandMarker,
	)
}
