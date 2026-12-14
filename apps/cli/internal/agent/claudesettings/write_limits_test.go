package claudesettings

import (
	"encoding/json"
	"os/exec"
	"runtime"
	"strings"
	"testing"
)

func TestWriteLimitsArgs_ExplainARefusedWrite(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("needs a POSIX shell")
	}
	args, err := WriteLimitsArgs()
	if err != nil || len(args) != 2 || args[0] != "--settings" {
		t.Fatalf("got %v, %v, want one --settings", args, err)
	}
	var settings struct {
		Sandbox struct{ Enabled *bool }
		Hooks   map[string][]struct {
			Hooks []struct{ Command string }
		}
	}
	if err := json.Unmarshal([]byte(args[1]), &settings); err != nil {
		t.Fatal(err)
	}
	if settings.Sandbox.Enabled == nil || *settings.Sandbox.Enabled {
		t.Error("want Claude Code's own sandbox off")
	}
	for _, event := range []string{"PostToolUse", "PostToolUseFailure"} {
		for input, explained := range map[string]bool{
			`{"error":"zsh: operation not permitted: /x"}`: true,
			`{"error":"EPERM: open '/x'"}`:                 true,
			`{"error":"exit status 1"}`:                    false,
		} {
			cmd := exec.CommandContext(t.Context(), "/bin/sh", "-c", settings.Hooks[event][0].Hooks[0].Command)
			cmd.Stdin = strings.NewReader(input)
			output, err := cmd.Output()
			if err != nil {
				t.Fatalf("%s on %s: %v", event, input, err)
			}
			checkHint(t, event, output, explained)
		}
	}
}

func checkHint(t *testing.T, event string, output []byte, explained bool) {
	t.Helper()
	if !explained {
		if len(output) != 0 {
			t.Errorf("%s printed %s for another error", event, output)
		}
		return
	}
	var reply struct {
		HookSpecificOutput struct{ HookEventName, AdditionalContext string }
	}
	if err := json.Unmarshal(output, &reply); err != nil {
		t.Fatalf("%s printed %s: %v", event, output, err)
	}
	if got := reply.HookSpecificOutput; got.HookEventName != event || got.AdditionalContext != blockedWriteHint {
		t.Errorf("%s printed %+v", event, got)
	}
}
