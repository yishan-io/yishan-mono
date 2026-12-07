package transcript

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func writeClaudeSession(t *testing.T, dir, id string, modTime time.Time, lines ...string) {
	t.Helper()
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(dir, id+".jsonl")
	if err := os.WriteFile(path, []byte(strings.Join(lines, "\n")+"\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.Chtimes(path, modTime, modTime); err != nil {
		t.Fatal(err)
	}
}

func claudeUserLine(cwd, entrypoint, content string) string {
	return `{"type":"user","cwd":"` + cwd + `","entrypoint":"` + entrypoint +
		`","message":{"role":"user","content":` + content + `}}`
}

func TestListClaudeSessions(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	cwd := "/work/my.repo"
	dir := filepath.Join(home, ".claude", "projects", "-work-my-repo")
	now := time.Now()

	writeClaudeSession(t, dir, "older", now.Add(-2*time.Hour),
		`{"type":"user","isMeta":true,"cwd":"/work/my.repo","message":{"content":"<local-command-caveat>x"}}`,
		claudeUserLine(cwd, "cli", `"<command-name>/clear</command-name>"`),
		claudeUserLine(cwd, "cli", `[{"type":"text","text":"Fix the login bug"}]`),
		`{"type":"ai-title","aiTitle":"Login fix"}`,
		`{"type":"custom-title","customTitle":"My login fix"}`,
		`{"type":"ai-title","aiTitle":"Login fix again"}`,
	)
	writeClaudeSession(t, dir, "newer", now.Add(-time.Hour),
		claudeUserLine(cwd, "cli", `"Add tests"`),
		`{"type":"ai-title","aiTitle":"Test coverage"}`,
	)
	writeClaudeSession(t, dir, "print-run", now, claudeUserLine(cwd, "sdk-cli", `"Scheduled job"`))
	writeClaudeSession(t, dir, "empty", now, `{"type":"mode","mode":"normal"}`)
	writeClaudeSession(t, dir, "other-dir", now, claudeUserLine("/work/my-repo", "cli", `"Not this folder"`))
	writeClaudeSession(t, filepath.Join(dir, "newer", "subagents"), "agent-1", now,
		claudeUserLine(cwd, "cli", `"Subagent prompt"`))

	sessions, err := ListClaudeSessions(cwd)
	if err != nil {
		t.Fatal(err)
	}
	want := []ClaudeSessionSummary{
		{SessionID: "newer", Name: "Test coverage", PreviewText: "Add tests", CWD: cwd},
		{SessionID: "older", Name: "My login fix", PreviewText: "Fix the login bug", CWD: cwd},
	}
	if len(sessions) != len(want) {
		t.Fatalf("sessions = %+v", sessions)
	}
	for i, session := range sessions {
		session.Timestamp = 0
		if session != want[i] {
			t.Errorf("session %d = %+v, want %+v", i, session, want[i])
		}
	}
}

func TestListClaudeSessions_UnknownFolder(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	sessions, err := ListClaudeSessions("/never/used")
	if err != nil || len(sessions) != 0 {
		t.Fatalf("sessions = %+v, err = %v", sessions, err)
	}
}

func TestListClaudeSessions_LongFolderName(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	cwd := "/" + strings.Repeat("a", 250)
	name := claudeProjectDirName(cwd)[:claudeProjectDirMaxLen] + "-abc123"
	writeClaudeSession(t, filepath.Join(home, ".claude", "projects", name), "long", time.Now(),
		claudeUserLine(cwd, "cli", `"Hello"`))

	sessions, err := ListClaudeSessions(cwd)
	if err != nil || len(sessions) != 1 || sessions[0].SessionID != "long" {
		t.Fatalf("sessions = %+v, err = %v", sessions, err)
	}
}
