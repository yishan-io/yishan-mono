package claude

import (
	"bytes"
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func writeSettings(t *testing.T, path, command string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		t.Fatal(err)
	}
	settings := `{"statusLine":{"type":"command","command":` + quoteJSON(command) + `}}`
	if err := os.WriteFile(path, []byte(settings), 0o600); err != nil {
		t.Fatal(err)
	}
}

func quoteJSON(text string) string {
	return `"` + strings.ReplaceAll(text, `"`, `\"`) + `"`
}

func statusLineInputIn(project string) string {
	return `{"cwd":` + quoteJSON(project) + `,"workspace":{"project_dir":` + quoteJSON(project) + `},` +
		strings.TrimPrefix(statusLineInputWithLimits, "{")
}

func TestStatusLine_WritesFeedAndPrintsUsage(t *testing.T) {
	dir := t.TempDir()
	statusLine := StatusLine{FeedPath: filepath.Join(dir, "run", StatusLineFileName)}
	var output bytes.Buffer

	statusLine.Run(context.Background(), strings.NewReader(statusLineInputWithLimits), &output)

	if got := strings.TrimSpace(output.String()); got != "5h 42% · 7d 19%" {
		t.Errorf("line = %q", got)
	}
	data, err := os.ReadFile(statusLine.FeedPath)
	if err != nil || string(data) != statusLineInputWithLimits {
		t.Errorf("feed = %q, %v", data, err)
	}
}

func TestStatusLine_RunsUserCommandWithInput(t *testing.T) {
	dir := t.TempDir()
	project := filepath.Join(dir, "project")
	configDir := filepath.Join(dir, "claude")
	writeSettings(t, filepath.Join(configDir, "settings.json"), "echo user")
	writeSettings(t, filepath.Join(project, ".claude", "settings.json"), `grep -o '"session_id":"[^"]*"'`)
	statusLine := StatusLine{FeedPath: filepath.Join(dir, StatusLineFileName), ClaudeConfigDir: configDir}
	var output bytes.Buffer

	statusLine.Run(context.Background(), strings.NewReader(statusLineInputIn(project)), &output)

	if got := strings.TrimSpace(output.String()); got != `"session_id":"s1"` {
		t.Errorf("line = %q, want the project command's output over the user's", got)
	}
}

func TestStatusLine_SkipsItselfAndKeepsQuietWithoutLimits(t *testing.T) {
	dir := t.TempDir()
	configDir := filepath.Join(dir, "claude")
	writeSettings(t, filepath.Join(configDir, "settings.json"), "'/x/yishan' "+StatusLineCommandName)
	statusLine := StatusLine{FeedPath: filepath.Join(dir, StatusLineFileName), ClaudeConfigDir: configDir}
	var output bytes.Buffer

	statusLine.Run(context.Background(), strings.NewReader(`{"session_id":"s1"}`), &output)

	if output.Len() != 0 {
		t.Errorf("line = %q, want none", output.String())
	}
	if _, err := os.Stat(statusLine.FeedPath); !os.IsNotExist(err) {
		t.Errorf("feed written without rate limits: %v", err)
	}
}
