package claudesettings

import (
	"encoding/json"
	"fmt"
	"strings"
)

// DisableOwnSandboxArgs turn Claude Code's own sandbox off for one process,
// without touching the user's files.
var DisableOwnSandboxArgs = []string{"--settings", `{"sandbox":{"enabled":false}}`}

// blockedWriteHint is what Claude reads after a write that macOS refused.
// Without it Claude guesses at the cause, and tells the user to change Claude
// Code's settings, which do not matter here.
const blockedWriteHint = `Yishan's write limits are on for this Claude Code process: macOS refuses every write ` +
	`outside the workspace, the project's context folder and Git data (except Git hooks), temporary folders, ` +
	`caches, and the folders the user allowed. This is the likely cause of "operation not permitted" here. ` +
	`Retrying, another tool or command, dangerouslyDisableSandbox, and Claude Code's own settings or permissions ` +
	`do not change it. If the write is needed, tell the user that Yishan blocked it and name the folder. They can ` +
	`allow the folder in Yishan under Settings > Write Limits, then close this chat and open it again.`

// WriteLimitsArgs are the arguments of a process whose writes Yishan limits:
// its own sandbox is off, and Claude learns why a write was refused. A hook
// tells it at that moment, because Claude Code keeps the system prompt of a
// conversation even when a later start has other limits.
func WriteLimitsArgs() ([]string, error) {
	type hook struct {
		Type    string `json:"type"`
		Command string `json:"command"`
	}
	type matcher struct {
		Matcher string `json:"matcher"`
		Hooks   []hook `json:"hooks"`
	}
	hooks := map[string][]matcher{}
	for event, tools := range map[string]string{
		"PostToolUseFailure": "Bash|Write|Edit|NotebookEdit",
		"PostToolUse":        "Bash", // a command can succeed although a write in it failed
	} {
		command, err := blockedWriteCommand(event)
		if err != nil {
			return nil, err
		}
		hooks[event] = []matcher{{Matcher: tools, Hooks: []hook{{Type: "command", Command: command}}}}
	}
	settings, err := json.Marshal(map[string]any{"sandbox": map[string]any{"enabled": false}, "hooks": hooks})
	if err != nil {
		return nil, fmt.Errorf("encode claude settings: %w", err)
	}
	return []string{"--settings", string(settings)}, nil
}

// blockedWriteCommand prints the hint when the tool's result, on stdin, names
// a refused operation. It always succeeds, so it never adds an error.
func blockedWriteCommand(event string) (string, error) {
	output, err := json.Marshal(map[string]any{
		"hookSpecificOutput": map[string]any{"hookEventName": event, "additionalContext": blockedWriteHint},
	})
	if err != nil {
		return "", fmt.Errorf("encode claude hook output: %w", err)
	}
	quoted := "'" + strings.ReplaceAll(string(output), "'", `'\''`) + "'"
	return `if grep -qiE 'operation not permitted|EPERM'; then printf '%s\n' ` + quoted + `; fi`, nil
}
