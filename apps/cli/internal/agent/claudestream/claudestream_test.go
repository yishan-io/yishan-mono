package claudestream

import (
	"bufio"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// fixtureLine is one recorded stream-json line with its direction.
type fixtureLine struct {
	Dir string          `json:"dir"`
	Msg json.RawMessage `json:"msg"`
}

// fixtureMsg holds the fields that identify a stream-json line.
type fixtureMsg struct {
	Type            string  `json:"type"`
	Subtype         string  `json:"subtype"`
	SessionID       string  `json:"session_id"`
	ParentToolUseID *string `json:"parent_tool_use_id"`
	Event           struct {
		Type string `json:"type"`
	} `json:"event"`
	Request struct {
		Subtype string `json:"subtype"`
	} `json:"request"`
}

// marker names a line as "<dir> <type>[/<subtype>]".
func (m fixtureMsg) marker(dir string) string {
	sub := m.Subtype
	switch m.Type {
	case "stream_event":
		sub = m.Event.Type
	case "control_request":
		sub = m.Request.Subtype
	case "control_response", "assistant", "user":
		sub = ""
	}
	if sub == "" {
		return dir + " " + m.Type
	}
	return dir + " " + m.Type + "/" + sub
}

type fixture struct {
	raw   string
	lines []fixtureLine
	msgs  []fixtureMsg
}

func loadFixture(t *testing.T, name string) fixture {
	t.Helper()
	data, err := os.ReadFile(filepath.Join("testdata", name+".jsonl"))
	if err != nil {
		t.Fatalf("read fixture: %v", err)
	}
	f := fixture{raw: string(data)}
	scanner := bufio.NewScanner(strings.NewReader(f.raw))
	scanner.Buffer(make([]byte, 0, 1<<20), 1<<22)
	for n := 1; scanner.Scan(); n++ {
		var line fixtureLine
		if err := json.Unmarshal(scanner.Bytes(), &line); err != nil {
			t.Fatalf("%s line %d: %v", name, n, err)
		}
		var msg fixtureMsg
		if err := json.Unmarshal(line.Msg, &msg); err != nil {
			t.Fatalf("%s line %d msg: %v", name, n, err)
		}
		if line.Dir != "send" && line.Dir != "recv" {
			t.Fatalf("%s line %d: dir %q", name, n, line.Dir)
		}
		if msg.Type == "" {
			t.Fatalf("%s line %d: no type", name, n)
		}
		f.lines = append(f.lines, line)
		f.msgs = append(f.msgs, msg)
	}
	if err := scanner.Err(); err != nil {
		t.Fatalf("scan fixture: %v", err)
	}
	return f
}

func (f fixture) count(marker string) int {
	n := 0
	for i, m := range f.msgs {
		if m.marker(f.lines[i].Dir) == marker {
			n++
		}
	}
	return n
}

func (f fixture) initSessionID() string {
	for _, m := range f.msgs {
		if m.Type == "system" && m.Subtype == "init" {
			return m.SessionID
		}
	}
	return ""
}

func TestFixtures_coverScenarios(t *testing.T) {
	tests := []struct {
		name string
		want map[string]int
	}{
		{"plain_turn", map[string]int{"send control_request/initialize": 1, "recv result/success": 1}},
		{"two_turns", map[string]int{"send user": 2, "recv result/success": 2, "recv system/init": 2}},
		{"tool_call", map[string]int{"recv control_request/can_use_tool": 0, "recv result/success": 1}},
		{"permission_denied", map[string]int{"recv control_request/can_use_tool": 1, "send control_response": 1}},
		{"ask_user_question", map[string]int{"recv control_request/can_use_tool": 1, "recv result/success": 1}},
		{"interrupt", map[string]int{
			"send control_request/interrupt": 1, "recv result/error_during_execution": 1, "recv result/success": 1,
		}},
		{"resume", map[string]int{"recv result/success": 1}},
		{"set_model", map[string]int{
			"send control_request/set_model": 1, "send control_request/set_permission_mode": 1,
			"send control_request/set_max_thinking_tokens": 1,
		}},
		{"subagent", map[string]int{"recv system/task_started": 1, "recv system/task_notification": 1}},
		{"compact", map[string]int{"recv system/compact_boundary": 1}},
		{"background_bash", map[string]int{"recv system/task_started": 3, "recv system/task_notification": 3}},
		{"background_bash_late", map[string]int{"recv result/success": 2, "recv system/task_notification": 1}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			f := loadFixture(t, tt.name)
			for marker, want := range tt.want {
				if got := f.count(marker); got != want {
					t.Errorf("%s: got %d, want %d", marker, got, want)
				}
			}
		})
	}
}

func TestFixtures_resumeKeepsSessionID(t *testing.T) {
	first := loadFixture(t, "two_turns").initSessionID()
	resumed := loadFixture(t, "resume").initSessionID()
	if first == "" || first != resumed {
		t.Fatalf("resume session %q, want %q", resumed, first)
	}
}

func TestFixtures_subagentMessagesHaveParent(t *testing.T) {
	f := loadFixture(t, "subagent")
	for _, m := range f.msgs {
		if m.Type == "assistant" && m.ParentToolUseID != nil && *m.ParentToolUseID != "" {
			return
		}
	}
	t.Fatal("no sub-agent assistant message with parent_tool_use_id")
}

func TestFixtures_areScrubbed(t *testing.T) {
	paths, err := filepath.Glob(filepath.Join("testdata", "*.jsonl"))
	if err != nil || len(paths) == 0 {
		t.Fatalf("glob fixtures: %v (%d files)", err, len(paths))
	}
	banned := []string{"/Users/", "/private/tmp/", "@gmail."}
	const placeholderEmail = `"email":"user@example.com"`
	for _, p := range paths {
		f := loadFixture(t, strings.TrimSuffix(filepath.Base(p), ".jsonl"))
		for _, b := range banned {
			if strings.Contains(f.raw, b) {
				t.Errorf("%s contains %q", p, b)
			}
		}
		if f.count("send control_request/initialize") == 1 && !strings.Contains(f.raw, placeholderEmail) {
			t.Errorf("%s: account email is not the placeholder", p)
		}
	}
}
