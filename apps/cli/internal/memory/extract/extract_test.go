package extract

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"yishan/apps/cli/internal/memory"
	"yishan/apps/cli/internal/memory/entry"
)

// fakeMemory holds entries per scope and records saves and supersedes.
type fakeMemory struct {
	config     memory.Config
	entries    map[memory.Scope][]entry.Entry
	saved      []memory.SaveRequest
	superseded []string
}

func (f *fakeMemory) Config() memory.Config { return f.config }

func (f *fakeMemory) List(_ context.Context, t memory.Target, _ bool) ([]entry.Entry, error) {
	return f.entries[t.Scope], nil
}

func (f *fakeMemory) Save(_ context.Context, req memory.SaveRequest) (entry.Entry, error) {
	f.saved = append(f.saved, req)
	slug := req.Slug
	if slug == "" {
		slug = entry.Slugify(req.Title)
	}
	return entry.Entry{Slug: slug, Title: req.Title}, nil
}

func (f *fakeMemory) Supersede(_ context.Context, origin memory.Origin, _ memory.Target, slug, by string) (
	entry.Entry, error) {
	f.superseded = append(f.superseded, slug+">"+by+"@"+origin.BatchID)
	return entry.Entry{}, nil
}

type fakeCompleter struct {
	answer  string
	err     error
	mu      sync.Mutex
	prompts []string
}

func (f *fakeCompleter) Complete(_ context.Context, _, _, prompt string) (string, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.prompts = append(f.prompts, prompt)
	return f.answer, f.err
}

func (f *fakeCompleter) calls() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return len(f.prompts)
}

type fakeMarks map[string]string

func (m fakeMarks) Get(_ context.Context, source, key string) (string, error) {
	return m[source+":"+key], nil
}

func (m fakeMarks) Set(_ context.Context, source, key, mark string, _ time.Time) error {
	m[source+":"+key] = mark
	return nil
}

var longUserText = strings.Repeat("We decided to keep the daemon the only writer of memory. ", 5)

func newTestRunner(mem *fakeMemory, completer *fakeCompleter, marks fakeMarks) *Runner {
	return NewRunner(Deps{
		Memory: mem, Completer: completer, Marks: marks,
		Ys: func(_, after string) ([]Turn, string, error) {
			// e3 is the transcript's last entry, which is not a message.
			all := []Turn{{ID: "e1", Role: "user", Text: longUserText}, {ID: "e2", Role: "assistant", Text: "Noted."}}
			if after == "e3" {
				return nil, "e3", nil
			}
			for i, turn := range all {
				if turn.ID == after {
					return all[i+1:], "e3", nil
				}
			}
			return all, "e3", nil
		},
		Workspaces: func(context.Context, string) (string, string, error) { return "p1", "o1", nil },
	})
}

func TestRunAppliesTheModelsOperationsAndMovesTheMark(t *testing.T) {
	mem := &fakeMemory{config: memory.Config{Enabled: true}, entries: map[memory.Scope][]entry.Entry{
		memory.ScopeProject: {{Slug: "old-writer", Type: entry.TypeDecision, Title: "Agents write memory files"}},
	}}
	completer := &fakeCompleter{answer: "```json\n" + `{"operations": [
		{"action": "create", "scope": "project", "type": "decision", "title": "The daemon is the only writer",
		 "body": "Only the daemon writes memory.", "supersedes": "old-writer"},
		{"action": "update", "scope": "project", "slug": "missing", "type": "decision", "title": "x", "body": "y"},
		{"action": "create", "scope": "user", "type": "decision", "title": "Company fact", "body": "z"}
	]}` + "\n```"}
	marks := fakeMarks{}
	r := newTestRunner(mem, completer, marks)
	if err := r.run(t.Context(), Job{Source: SourceYs, Key: "s1", WorkspaceID: "w1"}); err != nil {
		t.Fatal(err)
	}
	if len(mem.saved) != 1 || mem.saved[0].Target.ProjectID != "p1" ||
		mem.saved[0].Origin.Actor != memory.ActorExtraction || mem.saved[0].Source != "extraction: ys session s1" {
		t.Fatalf("saved = %+v", mem.saved)
	}
	if len(mem.superseded) != 1 || mem.superseded[0] != "old-writer>the-daemon-is-the-only-writer@"+
		mem.saved[0].Origin.BatchID {
		t.Fatalf("superseded = %v", mem.superseded)
	}
	prompt := completer.prompts[0]
	if !strings.Contains(prompt, "scope=project slug=old-writer type=decision: Agents write memory files") ||
		!strings.Contains(prompt, "### user\n"+strings.TrimSpace(longUserText)) {
		t.Fatalf("prompt = %s", prompt)
	}
	if marks["ys:s1"] != "e3" {
		t.Fatalf("mark = %q", marks["ys:s1"])
	}
	// The next run reads nothing new and asks nothing.
	if err := r.run(t.Context(), Job{Source: SourceYs, Key: "s1"}); err != nil || len(completer.prompts) != 1 {
		t.Fatalf("second run: %v, %d prompts", err, len(completer.prompts))
	}
}

func TestRunKeepsTheMarkWhenTheModelFails(t *testing.T) {
	mem := &fakeMemory{config: memory.Config{Enabled: true}}
	marks := fakeMarks{}
	r := newTestRunner(mem, &fakeCompleter{err: errors.New("rate limited")}, marks)
	if err := r.run(t.Context(), Job{Source: SourceYs, Key: "s1"}); err == nil {
		t.Fatal("a failed model call passed")
	}
	if len(marks) != 0 {
		t.Fatalf("marks = %v", marks)
	}
}

func TestRunDoesNothingWhileExtractionIsOff(t *testing.T) {
	completer := &fakeCompleter{}
	marks := fakeMarks{}
	r := newTestRunner(&fakeMemory{}, completer, marks)
	if err := r.run(t.Context(), Job{Source: SourceYs, Key: "s1"}); err != nil {
		t.Fatal(err)
	}
	if len(completer.prompts) != 0 || len(marks) != 0 {
		t.Fatalf("prompts = %d, marks = %v", len(completer.prompts), marks)
	}
}

func TestShortConversationsMoveTheMarkWithoutAsking(t *testing.T) {
	completer := &fakeCompleter{}
	marks := fakeMarks{}
	r := NewRunner(Deps{
		Memory: &fakeMemory{config: memory.Config{Enabled: true}}, Completer: completer, Marks: marks,
		Ys: func(string, string) ([]Turn, string, error) {
			return []Turn{{ID: "e1", Role: "user", Text: "hi"}}, "e1", nil
		},
	})
	if err := r.run(t.Context(), Job{Source: SourceYs, Key: "s1"}); err != nil {
		t.Fatal(err)
	}
	if len(completer.prompts) != 0 || marks["ys:s1"] != "e1" {
		t.Fatalf("prompts = %d, marks = %v", len(completer.prompts), marks)
	}
}

func TestTaskOutcomeIsReadOncePerContent(t *testing.T) {
	mem := &fakeMemory{config: memory.Config{Enabled: true}}
	completer := &fakeCompleter{answer: `{"operations": []}`}
	r := newTestRunner(mem, completer, fakeMarks{})
	job := Job{Source: SourceTask, Key: "t1", ProjectID: "p1", Title: "Move memory", Text: longUserText}
	for range 2 {
		if err := r.run(t.Context(), job); err != nil {
			t.Fatal(err)
		}
	}
	if len(completer.prompts) != 1 ||
		!strings.Contains(completer.prompts[0], "<task_outcome>\n### outcome\nTask: Move memory") ||
		!strings.Contains(completer.prompts[0], "Scopes you may write: project, org.") {
		t.Fatalf("prompts = %q", completer.prompts)
	}
	job.Text += " Updated."
	if err := r.run(t.Context(), job); err != nil || len(completer.prompts) != 2 {
		t.Fatalf("a changed outcome: %v, %d prompts", err, len(completer.prompts))
	}
}

func TestChunksSplitLongConversations(t *testing.T) {
	turn := strings.Repeat("x", maxTurnRunes)
	var turns []Turn
	for i := range 25 {
		turns = append(turns, Turn{ID: string(rune('a' + i)), Role: "user", Text: turn})
	}
	got := chunks(turns)
	if strings.Count(got[0].text, "### user") != 1 {
		t.Fatalf("one speaker's turns repeat the heading: %d", strings.Count(got[0].text, "### user"))
	}
	if len(got) != 3 || got[0].lastID != "i" || got[2].lastID != "y" {
		t.Fatalf("chunks = %d, last ids %q %q", len(got), got[0].lastID, got[len(got)-1].lastID)
	}
}

func TestClaudeTranscriptKeepsTheMainConversation(t *testing.T) {
	path := filepath.Join(t.TempDir(), "s.jsonl")
	lines := []string{
		`{"type":"mode","mode":"normal"}`,
		`{"type":"user","uuid":"u1","message":{"role":"user","content":"Use bun, not npm."}}`,
		`{"type":"assistant","uuid":"a1","message":{"content":[{"type":"thinking","thinking":"hm"},` +
			`{"type":"text","text":"Will do."},{"type":"tool_use","name":"Bash","input":{}}]}}`,
		`{"type":"user","uuid":"r1","message":{"content":[{"type":"tool_result","content":"ok"}]}}`,
		`{"type":"user","uuid":"m1","isMeta":true,"message":{"content":"<command-name>"}}`,
		`{"type":"assistant","uuid":"x1","isSidechain":true,"message":{"content":[{"type":"text","text":"sub"}]}}`,
	}
	if err := os.WriteFile(path, []byte(strings.Join(lines, "\n")+"\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	turns, last, err := readClaudeTranscript(path, "")
	if err != nil {
		t.Fatal(err)
	}
	if len(turns) != 2 || turns[0].Text != "Use bun, not npm." || turns[1].Text != "Will do.\n[tool Bash]" ||
		last != "x1" {
		t.Fatalf("turns = %+v, last = %q", turns, last)
	}
	if turns, _, _ := readClaudeTranscript(path, "a1"); len(turns) != 0 {
		t.Fatalf("after a1: %+v", turns)
	}
}

func TestClaudeTranscriptsOnlyUnderClaudeProjects(t *testing.T) {
	home := "/home/me"
	for path, want := range map[string]bool{
		"/home/me/.claude/projects/p/s.jsonl":         true,
		"/home/me/.claude/projects/../settings.jsonl": false,
		"/home/me/.claude/projects/p/s.json":          false,
		"/etc/passwd":                                 false,
		"relative/.claude/projects/p/s.jsonl":         false,
		"/home/me/.claude/projects-other/p/s.jsonl":   false,
	} {
		if got := ClaudeTranscriptAllowed(home, path); got != want {
			t.Errorf("%s: %v", path, got)
		}
	}
}

func TestScheduleWaitsForQuietAndNowRunsAtOnce(t *testing.T) {
	mem := &fakeMemory{config: memory.Config{Enabled: true}}
	completer := &fakeCompleter{answer: `{"operations": []}`}
	r := newTestRunner(mem, completer, fakeMarks{})
	r.deps.Delay = time.Hour
	r.Start()
	defer r.Stop()
	r.Schedule(Job{Source: SourceYs, Key: "s1"})
	r.Now(Job{Source: SourceTask, Key: "t1", ProjectID: "p1", Text: longUserText})
	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) && completer.calls() == 0 {
		time.Sleep(10 * time.Millisecond)
	}
	r.Stop()
	if got := completer.calls(); got != 1 || !strings.Contains(completer.prompts[0], "task_outcome") {
		t.Fatalf("prompts = %d", got)
	}
}
