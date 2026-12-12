package transcript

import (
	"maps"
	"os"
	"path/filepath"
	"testing"
)

func TestRunningClaudeSessions(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)

	running, err := RunningClaudeSessions()
	if err != nil || len(running) != 0 {
		t.Fatalf("without a sessions dir = %v, %v; want none", running, err)
	}

	dir := filepath.Join(home, ".claude", "sessions")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	for name, content := range map[string]string{
		"12.json":     `{"pid":12,"sessionId":"s-12","cwd":"/work"}`,
		"13.json":     `{"pid":13`,
		"14.json":     `{"pid":14}`,
		"12.abcd.key": "secret",
	} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	running, err = RunningClaudeSessions()
	if err != nil || !maps.Equal(running, map[string]int{"s-12": 12}) {
		t.Fatalf("running = %v, %v", running, err)
	}
}
