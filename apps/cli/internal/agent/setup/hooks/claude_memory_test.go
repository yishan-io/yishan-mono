package hooks

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

// The Claude memory hooks run at session start and at each turn's end, beside
// the notify hook, and Remove takes them out while the user's own hooks stay.
func TestClaudeMemoryHookIsInstalledAndRemoved(t *testing.T) {
	homeDir := t.TempDir()
	settingsPath := filepath.Join(homeDir, ".claude", "settings.json")
	if err := os.MkdirAll(filepath.Dir(settingsPath), 0o755); err != nil {
		t.Fatal(err)
	}
	custom := `{"hooks": {"SessionStart": [{"hooks": [{"type": "command", "command": "custom-start"}]}]}}`
	if err := os.WriteFile(settingsPath, []byte(custom), 0o644); err != nil {
		t.Fatal(err)
	}
	ctx := installContext{notifyScriptPath: "/m/notify.sh", memoryHookScriptPath: "/m/memory_hook.sh",
		homeDir: homeDir, goos: "darwin"}
	for range 2 { // installing again replaces the managed hook
		if err := (claudeInstaller{}).Install(ctx); err != nil {
			t.Fatal(err)
		}
	}
	stops := eventHooks(t, settingsPath, "Stop")
	notifyStop := buildClaudeManagedCommand("/m/notify.sh", "darwin", "Stop")
	if len(stops) != 2 || commandFromDefinition(t, stops[0]) != notifyStop ||
		commandFromDefinition(t, stops[1]) != "YISHAN_MANAGED_HOOK=claude bash '/m/memory_hook.sh' stop" {
		t.Fatalf("Stop = %v", stops)
	}
	starts := sessionStartHooks(t, settingsPath)
	if len(starts) != 2 {
		t.Fatalf("SessionStart = %v", starts)
	}
	managed, _ := starts[1].(map[string]any)
	command := commandFromDefinition(t, managed)
	wantCommand := "YISHAN_MANAGED_HOOK=claude bash '/m/memory_hook.sh'"
	if command != wantCommand || managed["matcher"] != claudeMemoryHookMatcher {
		t.Fatalf("managed hook = %v", managed)
	}
	if err := (claudeInstaller{}).Remove(ctx); err != nil {
		t.Fatal(err)
	}
	if starts := sessionStartHooks(t, settingsPath); len(starts) != 1 ||
		commandFromDefinition(t, starts[0]) != "custom-start" {
		t.Fatalf("after Remove, SessionStart = %v", starts)
	}
	if stops := eventHooks(t, settingsPath, "Stop"); len(stops) != 0 {
		t.Fatalf("after Remove, Stop = %v", stops)
	}
}

func sessionStartHooks(t *testing.T, settingsPath string) []any {
	t.Helper()
	return eventHooks(t, settingsPath, "SessionStart")
}

func eventHooks(t *testing.T, settingsPath, event string) []any {
	t.Helper()
	data, err := os.ReadFile(settingsPath)
	if err != nil {
		t.Fatal(err)
	}
	var settings struct {
		Hooks map[string][]any `json:"hooks"`
	}
	if err := json.Unmarshal(data, &settings); err != nil {
		t.Fatal(err)
	}
	return settings.Hooks[event]
}
