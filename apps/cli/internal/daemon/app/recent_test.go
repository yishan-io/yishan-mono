package app

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"testing"

	"yishan/apps/cli/internal/agent/recent"
)

type fakeProcessTerminals struct {
	found map[int]string
	err   error
}

func (f fakeProcessTerminals) SessionsOfProcesses(context.Context, []int) (map[int]string, error) {
	return f.found, f.err
}

func TestClaudeSessionListerMarksRunningSessions(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	write := func(path, content string) {
		t.Helper()
		path = filepath.Join(home, ".claude", path)
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	for _, id := range []string{"terminal", "elsewhere", "crashed", "past"} {
		write("projects/-repo/"+id+".jsonl",
			`{"type":"user","cwd":"/repo","entrypoint":"cli","message":{"role":"user","content":"hi"}}`+"\n")
	}
	write("sessions/1.json", `{"pid":1,"sessionId":"terminal"}`)
	write("sessions/2.json", `{"pid":2,"sessionId":"elsewhere"}`)
	write("sessions/3.json", `{"pid":3,"sessionId":"crashed"}`)

	tests := []struct {
		name      string
		terminals fakeProcessTerminals
		want      map[string]recent.RecentSession
	}{
		{
			name:      "names the terminal and drops an ended process",
			terminals: fakeProcessTerminals{found: map[int]string{1: "term-1", 2: ""}},
			want: map[string]recent.RecentSession{
				"terminal": {
					Running:    true,
					TerminalID: "term-1",
				},
				"elsewhere": {Running: true},
				"crashed":   {},
				"past":      {},
			},
		},
		{
			name:      "counts a session as running when the processes cannot be listed",
			terminals: fakeProcessTerminals{err: errors.New("ps failed")},
			want: map[string]recent.RecentSession{
				"terminal": {Running: true}, "elsewhere": {Running: true}, "crashed": {Running: true}, "past": {},
			},
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			sessions, err := claudeSessionLister(test.terminals)("/repo")
			if err != nil || len(sessions) != len(test.want) {
				t.Fatalf("sessions = %+v, %v", sessions, err)
			}
			for _, session := range sessions {
				want := test.want[session.SessionID]
				if session.Running != want.Running || session.TerminalID != want.TerminalID {
					t.Errorf("%s = %v %q, want %v %q", session.SessionID,
						session.Running, session.TerminalID, want.Running, want.TerminalID)
				}
			}
		})
	}
}
