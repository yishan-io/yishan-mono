package points

import (
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

func TestClaudeTurns_oneTurnPerMessageWithoutSummariesOrToolOutput(t *testing.T) {
	lines := []string{
		`{"type":"user","uuid":"u1","timestamp":"2026-12-15T10:00:00Z","message":{"role":"user","content":"Plan it"}}`,
		`{"type":"assistant","uuid":"a1","timestamp":"2026-12-15T10:00:01Z","message":{"id":"msg1","role":"assistant",` +
			`"content":[{"type":"text","text":"Reading."}]}}`,
		`{"type":"assistant","uuid":"a2","timestamp":"2026-12-15T10:00:02Z","message":{"id":"msg1","role":"assistant",` +
			`"content":[{"type":"tool_use","id":"t1","name":"Read","input":{}}]}}`,
		`{"type":"user","uuid":"r1","timestamp":"2026-12-15T10:00:03Z","message":{"role":"user",` +
			`"content":[{"type":"tool_result","tool_use_id":"t1","content":"secret file text"}]}}`,
		`{"type":"user","uuid":"c1","isCompactSummary":true,"timestamp":"2026-12-15T10:00:04Z",` +
			`"message":{"role":"user","content":"This session is being continued"}}`,
	}
	path := filepath.Join(t.TempDir(), "s.jsonl")
	if err := os.WriteFile(path, []byte(strings.Join(lines, "\n")+"\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	turns, err := ClaudeTurns(path)
	if err != nil {
		t.Fatal(err)
	}
	want := []Turn{
		{ID: "u1", Role: RoleUser, Text: "Plan it"},
		{ID: "a1", Role: RoleAssistant, Text: "Reading.\n[tool Read]"},
	}
	if !reflect.DeepEqual(turns, want) {
		t.Fatalf("turns = %+v, want %+v", turns, want)
	}
}
