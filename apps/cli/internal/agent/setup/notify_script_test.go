package setup

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os/exec"
	"runtime"
	"strings"
	"testing"
)

// runNotifyScript runs assets/notify.sh with stdin and args against a test
// ingress, and returns the request bodies it received.
func runNotifyScript(t *testing.T, stdin string, args ...string) []map[string]any {
	t.Helper()
	var bodies []map[string]any
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		data, _ := io.ReadAll(r.Body)
		var body map[string]any
		if err := json.Unmarshal(data, &body); err != nil {
			t.Errorf("notify.sh sent invalid JSON: %v\n%s", err, data)
		}
		bodies = append(bodies, body)
	}))
	defer server.Close()
	command := exec.Command("bash", append([]string{"assets/notify.sh"}, args...)...)
	command.Env = append(command.Environ(), "YISHAN_WORKSPACE_ID=ws", "YISHAN_TAB_ID=tab",
		"YISHAN_PANE_ID=pane", "YISHAN_HOOK_INGRESS_URL="+server.URL)
	command.Stdin = strings.NewReader(stdin)
	if output, err := command.CombinedOutput(); err != nil {
		t.Fatalf("notify.sh: %v\n%s", err, output)
	}
	return bodies
}

func TestNotifyScriptForwardsOnlyPullRequestCreations(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("notify.sh runs on Unix")
	}
	input, _ := json.Marshal(map[string]any{
		"tool_name":     "Bash",
		"tool_input":    map[string]any{"command": `gh pr create --title "Fix \"it\"" --body 'C:\path'`},
		"tool_response": map[string]any{"stdout": "line\twith tab\nhttps://github.com/acme/app/pull/42\n"},
	})
	bodies := runNotifyScript(t, string(input), "--agent", "claude", "--pr-created")
	if len(bodies) != 1 || bodies[0]["rawEventType"] != "PullRequestCreated" ||
		bodies[0]["payloadRaw"] != string(input) {
		t.Fatalf("expected the input forwarded unchanged, got %v", bodies)
	}

	other, _ := json.Marshal(map[string]any{"tool_name": "Bash", "tool_input": map[string]any{"command": "ls"}})
	if bodies := runNotifyScript(t, string(other), "--agent", "claude", "--pr-created"); len(bodies) != 0 {
		t.Fatalf("other commands must not be forwarded, got %v", bodies)
	}
}
