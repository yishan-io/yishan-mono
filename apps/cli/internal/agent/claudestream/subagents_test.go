package claudestream

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"yishan/apps/cli/internal/nativeagent/conversation"
)

func TestTranslator_subagentRunsAsAChildStream(t *testing.T) {
	f := loadFixture(t, "subagent")
	tr := NewTranslator()
	var parent []conversation.Event
	var child []ChildEvent
	for _, l := range f.lines {
		if l.Dir == "recv" {
			parent = append(parent, tr.Handle(l.Msg)...)
			child = append(child, tr.TakeChildEvents()...)
		}
	}
	var started conversation.EventSubagentStarted
	var finished conversation.EventSubagentFinished
	for _, event := range parent {
		switch e := event.(type) {
		case conversation.EventSubagentStarted:
			started = e
		case conversation.EventSubagentFinished:
			finished = e
		}
	}
	if started.ChildSessionID != "a64b9430a10b64fc1" || started.ToolCallID != "toolu_01NZzhSe3ANfbraTMaHtRqxv" ||
		started.Role != "general-purpose" || !started.Background {
		t.Fatalf("started = %+v", started)
	}
	if finished.Status != "completed" || !strings.Contains(finished.Summary, "alpha") || finished.TotalTokens != 12198 {
		t.Fatalf("finished = %+v", finished)
	}
	kinds := make([]string, 0, len(child))
	for _, event := range child {
		if event.ChildID != "a64b9430a10b64fc1" {
			t.Fatalf("child event of %q", event.ChildID)
		}
		kinds = append(kinds, eventName(event.Event))
	}
	if kinds[0] != "agent_start" || !slices.Contains(kinds, "tool_end Read") ||
		kinds[len(kinds)-1] != "settled aborted=false" {
		t.Fatalf("child events %q", kinds)
	}
	if got := eventKinds(parent); slices.Contains(got, "tool_end Read") || got[len(got)-1] != "settled aborted=false" {
		t.Fatalf("parent events %q", got)
	}
	if tr.Busy() || tr.ChildRunning("a64b9430a10b64fc1") {
		t.Fatal("translator busy after the sub-agent finished")
	}
}

func TestSession_subagentsComeFromTheTranscriptFolder(t *testing.T) {
	dir := t.TempDir()
	transcript := filepath.Join(dir, "00000000-0000-4000-8000-000000000001.jsonl")
	sub := filepath.Join(dir, "00000000-0000-4000-8000-000000000001", "subagents")
	if err := os.MkdirAll(sub, 0o700); err != nil {
		t.Fatal(err)
	}
	write := func(name, content string) {
		if err := os.WriteFile(filepath.Join(sub, name), []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	write(
		"agent-abc.meta.json",
		`{"agentType":"Explore","description":"Find it","toolUseId":"toolu_1","finished":true}`,
	)
	write("agent-abc.jsonl", strings.Join([]string{
		`{"type":"user","isSidechain":true,"uuid":"u1","timestamp":"2026-12-10T07:32:16.000Z",` +
			`"message":{"role":"user","content":"Look for notes"}}`,
		`{"type":"assistant","isSidechain":true,"uuid":"a1","timestamp":"2026-12-10T07:32:18.000Z",` +
			`"message":{"id":"m1","role":"assistant","content":[{"type":"text","text":"Found alpha"}]}}`,
	}, "\n")+"\n")
	write("agent-a.b.meta.json", `{}`)
	session, _, _ := openFake(t, fakeSetup{fixture: "plain_turn", transcript: transcript})
	runs, err := session.Subagents()
	if err != nil || len(runs) != 1 {
		t.Fatalf("subagents = %+v, %v", runs, err)
	}
	run := runs[0]
	if run.ID != "abc" || run.Role != "Explore" || run.ToolCallID != "toolu_1" || run.Status != "completed" ||
		run.Prompt != "Look for notes" || run.Summary != "Found alpha" || run.FinishedAt <= run.StartedAt {
		t.Fatalf("run = %+v", run)
	}
	page, err := session.ChildMessages("abc", "", 0)
	if err != nil || len(page.Messages) != 2 {
		t.Fatalf("child messages = %+v, %v", page, err)
	}
	if page, err := session.ChildMessages("../abc", "", 0); err != nil || len(page.Messages) != 0 {
		t.Fatalf("escaping id = %+v, %v", page, err)
	}
}
