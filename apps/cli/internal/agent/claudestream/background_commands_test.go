package claudestream

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"yishan/apps/cli/internal/nativeagent/conversation"
)

// commandEvents keeps the background command events, as "task status".
func commandEvents(events []conversation.Event) []string {
	var out []string
	for _, event := range events {
		if e, ok := event.(conversation.EventBackgroundCommand); ok {
			out = append(out, e.TaskID+" "+e.Status)
		}
	}
	return out
}

func TestTranslator_backgroundCommandsStartAndEnd(t *testing.T) {
	events := translate(t, "background_bash")
	got := strings.Join(commandEvents(events), ", ")
	want := "bs8pv1yrs running, bfrwn19ut running, btlfyk2ie running, " +
		"bfrwn19ut failed, bs8pv1yrs completed, btlfyk2ie stopped"
	if got != want {
		t.Fatalf("command events = %s, want %s", got, want)
	}
	for _, event := range events {
		switch e := event.(type) {
		case conversation.EventSubagentStarted, conversation.EventSubagentFinished:
			t.Fatalf("a shell command became a sub-agent: %+v", e)
		case conversation.EventBackgroundCommand:
			if e.TaskID == "bfrwn19ut" && e.Status == "failed" &&
				(e.ToolCallID != "toolu_fake1027" || !strings.Contains(e.Summary, "exit code 3")) {
				t.Fatalf("failed command = %+v", e)
			}
			if e.TaskID == "bs8pv1yrs" && e.Description != "Sleep 4 seconds then echo DONE" {
				t.Fatalf("command description = %q", e.Description)
			}
		}
	}
}

func TestTranslator_backgroundCommandEndsAfterTheTurn(t *testing.T) {
	events := translate(t, "background_bash_late")
	if got := strings.Join(commandEvents(events), ", "); got != "bdlz9eg9r running, bdlz9eg9r completed" {
		t.Fatalf("command events = %s", got)
	}
	ended := slicesIndex(events, func(e conversation.Event) bool {
		c, ok := e.(conversation.EventBackgroundCommand)
		return ok && c.Status == "completed"
	})
	settled := slicesIndex(events, func(e conversation.Event) bool {
		_, ok := e.(conversation.EventAgentSettled)
		return ok
	})
	if ended < settled {
		t.Fatalf("the command ended (%d) before the first turn settled (%d)", ended, settled)
	}
}

func slicesIndex(events []conversation.Event, match func(conversation.Event) bool) int {
	for i, event := range events {
		if match(event) {
			return i
		}
	}
	return -1
}

func TestTranslator_foregroundShellTaskIsNotABackgroundCommand(t *testing.T) {
	if got := commandEvents(translate(t, "side_question")); len(got) != 0 {
		t.Fatalf("command events = %v", got)
	}
}

func TestTranslator_processEndStopsRunningCommands(t *testing.T) {
	f := loadFixture(t, "background_bash")
	tr := NewTranslator()
	for i, l := range f.lines {
		if l.Dir == "recv" {
			tr.Handle(l.Msg)
		}
		if f.msgs[i].Subtype == "task_started" {
			break
		}
	}
	if !tr.Busy() {
		t.Fatal("translator not busy with a background command")
	}
	if got := strings.Join(commandEvents(tr.ProcessEnded()), ", "); got != "bs8pv1yrs stopped" {
		t.Fatalf("process end = %s", got)
	}
	if tr.subs.background != 0 || len(tr.ProcessEnded()) != 0 {
		t.Fatal("process end left a background task counted or a command running")
	}
}

func TestReadBackgroundCommands_fromTheTranscript(t *testing.T) {
	commands, err := readBackgroundCommands(filepath.Join("testdata", "transcript", "background-bash.jsonl"))
	if err != nil || len(commands) != 3 {
		t.Fatalf("commands = %+v, %v", commands, err)
	}
	want := []struct{ id, toolCallID, status, description, summary string }{
		{"bs8pv1yrs", "toolu_fake1015", "completed", "Sleep 4 seconds then echo DONE", "completed (exit code 0)"},
		{"bfrwn19ut", "toolu_fake1027", "failed", "Sleep 2 seconds, write oops to stderr, exit 3", "exit code 3"},
		{"btlfyk2ie", "toolu_fake1040", "stopped", "Sleep 300 seconds", ""},
	}
	for i, w := range want {
		c := commands[i]
		if c.ID != w.id || c.ToolCallID != w.toolCallID || c.Status != w.status || c.Description != w.description ||
			!strings.Contains(c.Summary, w.summary) || c.StartedAt == 0 || c.FinishedAt < c.StartedAt {
			t.Errorf("command %d = %+v, want %+v", i, c, w)
		}
	}
}

func TestSession_backgroundCommandsMergeTheTranscriptAndThisProcess(t *testing.T) {
	raw, err := os.ReadFile(filepath.Join("testdata", "transcript", "background-bash.jsonl"))
	if err != nil {
		t.Fatal(err)
	}
	// The transcript up to the three Bash results: none has ended.
	lines := strings.SplitAfter(string(raw), "\n")
	transcript := filepath.Join(t.TempDir(), "00000000-0000-4000-8000-000000001001.jsonl")
	if err := os.WriteFile(transcript, []byte(strings.Join(lines[:10], "")), 0o600); err != nil {
		t.Fatal(err)
	}
	session, _, _ := openFake(t, fakeSetup{fixture: "plain_turn", transcript: transcript})
	session.mu.Lock()
	session.translator.Handle([]byte(`{"type":"system","subtype":"task_started","task_id":"bfrwn19ut",` +
		`"tool_use_id":"toolu_fake1027","task_type":"local_bash","is_backgrounded":true}`))
	session.mu.Unlock()
	commands, err := session.BackgroundCommands()
	if err != nil || len(commands) != 3 {
		t.Fatalf("commands = %+v, %v", commands, err)
	}
	statuses := map[string]string{}
	for _, c := range commands {
		statuses[c.ID] = c.Status
	}
	if statuses["bs8pv1yrs"] != "stopped" || statuses["bfrwn19ut"] != "running" || statuses["btlfyk2ie"] != "stopped" {
		t.Fatalf("statuses = %v", statuses)
	}
}

func TestSession_stopsABackgroundCommand(t *testing.T) {
	session, rec, _ := openFake(t, fakeSetup{fixture: "stop_background_bash"})
	if _, err := session.Prompt(context.Background(), "sleep in the background", nil); err != nil {
		t.Fatal(err)
	}
	rec.waitFor(t, func(event conversation.Event) bool {
		_, ok := event.(conversation.EventAgentSettled)
		return ok
	})
	err := session.StopBackgroundCommand(context.Background(), "nope")
	if !errors.Is(err, ErrBackgroundCommandNotFound) {
		t.Fatalf("stop of an unknown command = %v", err)
	}
	if err := session.StopBackgroundCommand(context.Background(), "bnbwvcuei"); err != nil {
		t.Fatalf("stop = %v", err)
	}
	rec.waitFor(t, func(event conversation.Event) bool {
		c, ok := event.(conversation.EventBackgroundCommand)
		return ok && c.TaskID == "bnbwvcuei" && c.Status == "stopped"
	})
	err = session.StopBackgroundCommand(context.Background(), "bnbwvcuei")
	if !errors.Is(err, ErrBackgroundCommandNotFound) {
		t.Fatalf("second stop = %v", err)
	}
}
