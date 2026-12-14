package claudesettings

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os/exec"
	"runtime"
	"strings"
	"testing"

	"yishan/apps/cli/internal/sandbox/netproxy"
)

type limitSettings struct {
	Sandbox struct{ Enabled *bool }
	Hooks   map[string][]struct {
		Matcher string
		Hooks   []struct{ Command string }
	}
}

func limitsFor(t *testing.T, writes, network bool) limitSettings {
	t.Helper()
	if runtime.GOOS == "windows" {
		t.Skip("needs a POSIX shell")
	}
	args, err := LimitsArgs(writes, network)
	if err != nil || len(args) != 2 || args[0] != "--settings" {
		t.Fatalf("got %v, %v, want one --settings", args, err)
	}
	var settings limitSettings
	if err := json.Unmarshal([]byte(args[1]), &settings); err != nil {
		t.Fatal(err)
	}
	if settings.Sandbox.Enabled == nil || *settings.Sandbox.Enabled {
		t.Error("want Claude Code's own sandbox off")
	}
	return settings
}

// explain runs an event's hooks of a tool on its result, and returns what
// Claude reads.
func (s limitSettings) explain(t *testing.T, event, tool, input string, env ...string) []string {
	t.Helper()
	var hints []string
	for _, matcher := range s.Hooks[event] {
		if !strings.Contains("|"+matcher.Matcher+"|", "|"+tool+"|") {
			continue
		}
		cmd := exec.CommandContext(t.Context(), "/bin/sh", "-c", matcher.Hooks[0].Command)
		cmd.Stdin, cmd.Env = strings.NewReader(input), append(cmd.Environ(), env...)
		output, err := cmd.Output()
		if err != nil {
			t.Fatalf("%s on %s: %v", event, input, err)
		}
		if len(output) == 0 {
			continue
		}
		var reply struct {
			HookSpecificOutput struct{ HookEventName, AdditionalContext string }
		}
		if err := json.Unmarshal(output, &reply); err != nil || reply.HookSpecificOutput.HookEventName != event {
			t.Fatalf("%s printed %s: %v", event, output, err)
		}
		hints = append(hints, reply.HookSpecificOutput.AdditionalContext)
	}
	return hints
}

func TestLimitsArgs_ExplainARefusedOperation(t *testing.T) {
	cases := []struct {
		name            string
		writes, network bool
		want            []string
	}{
		{name: "recording only"},
		{name: "writes", writes: true, want: []string{blockedWriteHint}},
		{name: "network", network: true, want: []string{blockedConnectionHint}},
		{name: "both", writes: true, network: true, want: []string{blockedWriteHint, blockedConnectionHint}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			settings := limitsFor(t, tc.writes, tc.network)
			for _, event := range []string{"PostToolUse", "PostToolUseFailure"} {
				for _, input := range []string{`{"error":"zsh: operation not permitted: /x"}`, `{"error":"EPERM: open"}`} {
					if got := settings.explain(
						t,
						event,
						"Bash",
						input,
					); strings.Join(
						got,
						"\n",
					) != strings.Join(
						tc.want,
						"\n",
					) {
						t.Errorf("%s on %s: got %q, want %q", event, input, got, tc.want)
					}
				}
				if got := settings.explain(t, event, "Bash", `{"error":"exit status 1"}`); got != nil {
					t.Errorf("%s explains another error with %q", event, got)
				}
			}
		})
	}
}

func TestLimitsArgs_NameRefusedDomains(t *testing.T) {
	refused := "a.test\nb.test"
	proxy := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if name, _, _ := r.BasicAuth(); name != "me" || r.URL.Path != netproxy.RefusedPath {
			t.Errorf("the hook asked %s as %q", r.URL, name)
		}
		_, _ = io.WriteString(w, refused)
		refused = ""
	}))
	defer proxy.Close()
	settings := limitsFor(t, false, true)
	env := []string{netproxy.URLVariable + "=" + strings.Replace(proxy.URL, "http://", "http://me:x@", 1)}
	got := settings.explain(t, "PostToolUse", "WebFetch", `{}`, env...)
	if len(got) != 1 || !strings.Contains(got[0], "just asked for: a.test b.test.") {
		t.Fatalf("got %q, want both domains", got)
	}
	if got := settings.explain(t, "PostToolUseFailure", "Bash", `{}`, env...); got != nil {
		t.Errorf("told again: %q", got)
	}
	proxy.Close()
	if got := settings.explain(t, "PostToolUse", "Bash", `{}`, env...); got != nil {
		t.Errorf("without the proxy: %q", got)
	}
}
