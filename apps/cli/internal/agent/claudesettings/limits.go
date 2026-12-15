package claudesettings

import (
	"encoding/json"
	"fmt"
	"strings"

	"yishan/apps/cli/internal/sandbox/netproxy"
)

// blockedWriteHint is what Claude reads after a write that macOS refused.
// Without it Claude guesses at the cause, and tells the user to change Claude
// Code's settings, which do not matter here.
const blockedWriteHint = `Yishan's write limits are on for this Claude Code process: macOS refuses every write ` +
	`outside the workspace, the project's context folder and Git data (except Git hooks), temporary folders, ` +
	`caches, and the folders the user allowed. This is the likely cause of "operation not permitted" here. ` +
	`Retrying, another tool or command, dangerouslyDisableSandbox, and Claude Code's own settings or permissions ` +
	`do not change it. If the write is needed, tell the user that Yishan blocked it, name the folder, and end your ` +
	`turn. They can allow the folder in this chat, or in Yishan under Settings > Write Limits. Yishan then starts ` +
	`Claude Code again with this conversation before the next message, and the write works from then on.`

// blockedConnectionHint is the same for a program that connects past the
// proxy.
const blockedConnectionHint = `Yishan's network limits are on for this Claude Code process: programs reach the ` +
	`internet only through the proxy in HTTPS_PROXY, and macOS refuses every other connection except to this ` +
	`computer. That can be the cause of "operation not permitted" on a connection here. Git over SSH is set up for ` +
	`the proxy; other SSH commands and programs that ignore the proxy variables cannot connect, whichever domains ` +
	`are allowed. dangerouslyDisableSandbox and Claude Code's own settings do not change it. If the user needs ` +
	`this, tell them.`

// blockedDomainsMark stands for the refused domains in blockedDomainsHint.
const blockedDomainsMark = "DOMAINS"

const blockedDomainsHint = `Yishan's network limits are on, and the user does not let agents reach these domains, ` +
	`which Claude Code or a program it started just asked for: ` + blockedDomainsMark + `. Retrying, another tool or ` +
	`program, dangerouslyDisableSandbox, and Claude Code's own settings or permissions do not change it. If the ` +
	`domain is needed, tell the user that Yishan blocked it and name the domain. They can allow it in this chat, or ` +
	`in Yishan under Settings > Network Limits; that applies at once, without a restart.`

type hookCommand struct {
	Type    string `json:"type"`
	Command string `json:"command"`
}

type hookMatcher struct {
	Matcher string        `json:"matcher"`
	Hooks   []hookCommand `json:"hooks"`
}

// LimitsArgs are the arguments of a process that runs in Yishan's sandbox:
// its own sandbox is off, and Claude learns why a write or a connection was
// refused. Hooks tell it at that moment, because Claude Code keeps the system
// prompt of a conversation even when a later start has other limits.
func LimitsArgs(writes, network bool) ([]string, error) {
	hooks := map[string][]hookMatcher{}
	// A command can succeed although a write or a request in it failed.
	for _, event := range []string{"PostToolUse", "PostToolUseFailure"} {
		matchers, err := limitHooks(event, writes, network)
		if err != nil {
			return nil, err
		}
		if len(matchers) > 0 {
			hooks[event] = matchers
		}
	}
	settings := map[string]any{"sandbox": map[string]any{"enabled": false}}
	if len(hooks) > 0 {
		settings["hooks"] = hooks
	}
	encoded, err := json.Marshal(settings)
	if err != nil {
		return nil, fmt.Errorf("encode claude settings: %w", err)
	}
	return []string{"--settings", string(encoded)}, nil
}

func limitHooks(event string, writes, network bool) ([]hookMatcher, error) {
	type explained struct {
		tools, hint string
		command     func(event, hint string) (string, error)
	}
	var hints []explained
	if writes {
		tools := "Bash"
		if event == "PostToolUseFailure" {
			tools = "Bash|Write|Edit|NotebookEdit"
		}
		hints = append(hints, explained{tools, blockedWriteHint, refusedOperationCommand})
	}
	if network {
		hints = append(hints, explained{"Bash", blockedConnectionHint, refusedOperationCommand},
			explained{"Bash|WebFetch", blockedDomainsHint, refusedDomainsCommand})
	}
	matchers := make([]hookMatcher, 0, len(hints))
	for _, hint := range hints {
		command, err := hint.command(event, hint.hint)
		if err != nil {
			return nil, err
		}
		matchers = append(matchers, hookMatcher{
			Matcher: hint.tools, Hooks: []hookCommand{{Type: "command", Command: command}},
		})
	}
	return matchers, nil
}

// refusedOperationCommand prints the hint when the tool's result, on stdin,
// names a refused operation. It always succeeds, so it never adds an error.
func refusedOperationCommand(event, hint string) (string, error) {
	output, err := hookOutput(event, hint)
	if err != nil {
		return "", err
	}
	return `if grep -qiE 'operation not permitted|EPERM'; then printf '%s\n' ` + shellQuote(output) + `; fi`, nil
}

// refusedDomainsCommand prints the hint when the proxy refused domains since
// it was last asked. It always succeeds too.
func refusedDomainsCommand(event, hint string) (string, error) {
	output, err := hookOutput(event, hint)
	if err != nil {
		return "", err
	}
	before, after, _ := strings.Cut(output, blockedDomainsMark)
	return `domains=$(curl -q -s -m 2 --noproxy '*' "$` + netproxy.URLVariable + netproxy.RefusedPath +
		`" | paste -s -d ' ' -); if [ -n "$domains" ]; then printf '%s%s%s\n' ` +
		shellQuote(before) + ` "$domains" ` + shellQuote(after) + `; fi`, nil
}

func hookOutput(event, hint string) (string, error) {
	output, err := json.Marshal(map[string]any{
		"hookSpecificOutput": map[string]any{"hookEventName": event, "additionalContext": hint},
	})
	if err != nil {
		return "", fmt.Errorf("encode claude hook output: %w", err)
	}
	return string(output), nil
}

func shellQuote(text string) string { return "'" + strings.ReplaceAll(text, "'", `'\''`) + "'" }
