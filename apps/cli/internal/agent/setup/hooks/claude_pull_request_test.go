package hooks

import (
	"os"
	"path/filepath"
	"testing"
)

func TestClaudePullRequestHookIsInstalledOnceForBash(t *testing.T) {
	homeDir := t.TempDir()
	settingsPath := filepath.Join(homeDir, ".claude", "settings.json")
	if err := os.MkdirAll(filepath.Dir(settingsPath), 0o755); err != nil {
		t.Fatal(err)
	}
	ctx := installContext{notifyScriptPath: "/m/notify.sh", homeDir: homeDir, goos: "darwin"}
	for range 2 { // installing again replaces the managed hooks
		if err := (claudeInstaller{}).Install(ctx); err != nil {
			t.Fatal(err)
		}
	}
	hooks := eventHooks(t, settingsPath, "PostToolUse")
	if len(hooks) != 2 {
		t.Fatalf("PostToolUse = %v", hooks)
	}
	bash, _ := hooks[1].(map[string]any)
	want := "YISHAN_MANAGED_HOOK=claude bash '/m/notify.sh' --agent claude --pr-created"
	if bash["matcher"] != "Bash" || commandFromDefinition(t, bash) != want {
		t.Fatalf("pull request hook = %v", bash)
	}
	if err := (claudeInstaller{}).Remove(ctx); err != nil {
		t.Fatal(err)
	}
	if hooks := eventHooks(t, settingsPath, "PostToolUse"); len(hooks) != 0 {
		t.Fatalf("after Remove, PostToolUse = %v", hooks)
	}
}
