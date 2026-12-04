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

// claudeMemoryHookMatcher names the session starts that get the memory block:
// a new or cleared session, and one whose context was just compacted. A
// resumed session still has it in its transcript.
const claudeMemoryHookMatcher = "startup|clear|compact"

// claudeMemoryHookTimeout bounds the memory hook, in seconds.
const claudeMemoryHookTimeout = 15

func (claudeInstaller) Install(ctx installContext) error {
	events := buildManagedClaudeEvents(ctx.notifyScriptPath, ctx.goos)
	if ctx.memoryHookScriptPath != "" {
		events = append(events, claudeMemoryEvent(ctx.memoryHookScriptPath, ctx.goos))
	}
	return ensureClaudeHookSettings(events, ctx.homeDir)
}

// claudeMemoryEvent prints the session's memory at session start; Claude
// adds a SessionStart hook's output to the session's context.
func claudeMemoryEvent(scriptPath string, goos string) claudeEvent {
	timeout := claudeMemoryHookTimeout
	return claudeEvent{
		name: "SessionStart",
		definition: claudeDefinition{
			Matcher: claudeMemoryHookMatcher,
			Hooks: []claudeCommand{
				{Type: "command", Command: buildClaudeScriptCommand(scriptPath, goos), Timeout: &timeout},
			},
		},
	}
}

func ensureClaudeHookSettings(events []claudeEvent, homeDir string) error {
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

	for _, event := range events {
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

// claudeEvent is one managed hook of a Claude settings event.
type claudeEvent struct {
	name       string
	definition claudeDefinition
}

func buildManagedClaudeEvents(notifyScriptPath string, goos string) []claudeEvent {
	return []claudeEvent{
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
	return buildClaudeScriptCommand(notifyScriptPath, goos) + " --agent claude --event " + eventName
}

// buildClaudeScriptCommand runs a managed script, marked so Remove finds it.
func buildClaudeScriptCommand(scriptPath string, goos string) string {
	if goos == "windows" {
		return claudeManagedCommandMarker + " powershell.exe -NoProfile -ExecutionPolicy Bypass " +
			"-File " + quotePowerShellPath(scriptPath)
	}
	return claudeManagedCommandMarker + " bash " + quoteShellPath(scriptPath)
}

func (claudeInstaller) Remove(ctx installContext) error {
	return removeManagedCommandsFromConfig(
		filepath.Join(ctx.homeDir, ".claude", "settings.json"),
		[]string{"SessionStart", "UserPromptSubmit", "Stop", "PostToolUse", "PostToolUseFailure", "PermissionRequest"},
		claudeManagedCommandMarker,
	)
}
