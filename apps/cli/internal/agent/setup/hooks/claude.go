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
		events = append(events, claudeMemoryEvents(ctx.memoryHookScriptPath, ctx.goos)...)
	}
	return ensureClaudeHookSettings(events, ctx.homeDir)
}

// claudeMemoryEvents print the session's memory at session start, which
// Claude adds to the session's context, and hand each finished turn to the
// daemon's memory extraction.
func claudeMemoryEvents(scriptPath string, goos string) []claudeEvent {
	timeout := claudeMemoryHookTimeout
	command := buildClaudeScriptCommand(scriptPath, goos)
	return []claudeEvent{
		{
			name: "SessionStart",
			definition: claudeDefinition{
				Matcher: claudeMemoryHookMatcher,
				Hooks:   []claudeCommand{{Type: "command", Command: command, Timeout: &timeout}},
			},
		},
		{
			name: "Stop",
			definition: claudeDefinition{
				Hooks: []claudeCommand{{Type: "command", Command: command + " stop", Timeout: &timeout}},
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

	// Strip the managed commands of each event once, then add this install's:
	// an event may get more than one (Stop notifies and extracts memory).
	cleaned := map[string]bool{}
	for _, event := range events {
		if !cleaned[event.name] {
			hooksValue[event.name] = withoutManagedClaudeCommands(hooksValue[event.name])
			cleaned[event.name] = true
		}
		definitions, _ := hooksValue[event.name].([]any)
		hooksValue[event.name] = append(definitions, event.definition)
	}

	return writeJSONObject(settingsPath, settings)
}

// withoutManagedClaudeCommands drops Yishan's commands from one event's
// definitions, keeping the user's own.
func withoutManagedClaudeCommands(value any) []any {
	current, _ := value.([]any)
	kept := make([]any, 0, len(current)+2)
	for _, definition := range current {
		if cleaned, keep := removeManagedHookCommands(definition, claudeManagedCommandMarker); keep {
			kept = append(kept, cleaned)
		}
	}
	return kept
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
			// A second PostToolUse hook, for Bash only, forwards the call's input
			// and output when it ran `gh pr create`, so the daemon tracks the
			// pull request the agent opened.
			name: "PostToolUse",
			definition: claudeDefinition{
				Matcher: "Bash",
				Hooks: []claudeCommand{
					{Type: "command", Command: buildClaudeScriptCommand(notifyScriptPath, goos) +
						" --agent claude --pr-created"},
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
