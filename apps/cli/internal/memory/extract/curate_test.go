package extract

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"yishan/apps/cli/internal/memory"
	"yishan/apps/cli/internal/memory/entry"
)

type fakeCuration struct {
	scopes    []memory.CurationScope
	latest    int64
	pruned    []time.Time
	archives  []string
	distilled []string
	outcomes  []memory.TaskOutcome
}

func (f *fakeCuration) CurationScopes(context.Context) []memory.CurationScope { return f.scopes }

func (f *fakeCuration) LatestChange(context.Context, string) (int64, error) { return f.latest, nil }

func (f *fakeCuration) PruneHistory(_ context.Context, before time.Time) (int64, error) {
	f.pruned = append(f.pruned, before)
	return 0, nil
}

func (f *fakeCuration) PendingArchives(string) []string {
	var pending []string
	for _, path := range f.archives {
		if !contains(f.distilled, path) {
			pending = append(pending, path)
		}
	}
	return pending
}

func (f *fakeCuration) MarkArchiveDistilled(path string) error {
	f.distilled = append(f.distilled, path)
	return nil
}

func (f *fakeCuration) TaskOutcomes(context.Context) []memory.TaskOutcome { return f.outcomes }

func contains(list []string, s string) bool {
	for _, item := range list {
		if item == s {
			return true
		}
	}
	return false
}

var projectScope = memory.CurationScope{
	Target: memory.Target{Scope: memory.ScopeProject, ProjectID: "p1"}, Dir: "/ctx/memory", ContextRoot: "/ctx",
}

func newCurationRunner(mem *fakeMemory, completer *fakeCompleter, cur *fakeCuration) (*Runner, fakeMarks) {
	marks := fakeMarks{}
	return NewRunner(Deps{Memory: mem, Completer: completer, Marks: marks, Curation: cur}), marks
}

func TestCurationTidiesAChangedScopeOnce(t *testing.T) {
	mem := &fakeMemory{config: memory.Config{}, entries: map[memory.Scope][]entry.Entry{
		memory.ScopeProject: {
			{Slug: "squash", Type: entry.TypeDecision, Title: "Squash merge on main", Body: "Use squash merges."},
			{Slug: "squash-2", Type: entry.TypeDecision, Title: "We squash merge PRs into main because history…",
				Body: "Squash."},
			{Slug: "long", Type: entry.TypeDiscovery, Title: "Long", Body: strings.Repeat("x", maxCurateEntryRunes+1)},
			{Slug: "pinned", Type: entry.TypeConvention, Title: "Pinned", Body: "Kept.", Pinned: true},
		},
	}}
	completer := &fakeCompleter{answer: `{"operations": [
		{"action": "update", "scope": "project", "slug": "squash", "type": "decision", "title": "Squash merge PRs",
		 "body": "Use squash merges; history stays linear."},
		{"action": "supersede", "scope": "project", "slug": "squash-2", "by": "squash"},
		{"action": "update", "scope": "project", "slug": "long", "type": "discovery", "title": "Short", "body": "y"},
		{"action": "supersede", "scope": "project", "slug": "pinned", "by": "squash"},
		{"action": "create", "scope": "project", "type": "decision", "title": "New", "body": "z"}
	]}`}
	cur := &fakeCuration{scopes: []memory.CurationScope{projectScope}, latest: 7}
	r, marks := newCurationRunner(mem, completer, cur)
	if err := r.run(t.Context(), Job{Source: SourceCurate}); err != nil {
		t.Fatal(err)
	}
	if len(mem.saved) != 1 || mem.saved[0].Slug != "squash" || mem.saved[0].Origin.Actor != memory.ActorCuration {
		t.Fatalf("saved = %+v", mem.saved)
	}
	if len(mem.superseded) != 1 || !strings.HasPrefix(mem.superseded[0], "squash-2>squash@") {
		t.Fatalf("superseded = %v", mem.superseded)
	}
	listing := completer.prompts[0]
	if strings.Contains(listing, "Pinned") || !strings.Contains(listing, "slug=long") ||
		!strings.Contains(listing, "can only be superseded") {
		t.Fatalf("listing = %s", listing)
	}
	if marks["curate:/ctx/memory"] != curationMark(curatePrompt, 7) {
		t.Fatalf("marks = %v", marks)
	}
	if err := r.run(t.Context(), Job{Source: SourceCurate}); err != nil || completer.calls() != 1 {
		t.Fatalf("an unchanged scope was tidied again: %v, %d", err, completer.calls())
	}
}

// A changed prompt is applied once to a scope that did not change, also when
// its history was pruned; the mark of an older release counts as another
// prompt.
func TestCurationAppliesAChangedPromptOnce(t *testing.T) {
	tests := []struct {
		name   string
		mark   string
		latest int64
		calls  int
	}{
		{name: "mark without a prompt", mark: "7", latest: 7, calls: 1},
		{name: "another prompt", mark: curationMark("old prompt", 7), latest: 7, calls: 1},
		{name: "another prompt, history pruned", mark: curationMark("old prompt", 7), calls: 1},
		{name: "same prompt", mark: curationMark(curatePrompt, 7), latest: 7},
		{name: "same prompt, history pruned", mark: curationMark(curatePrompt, 7)},
		{name: "same prompt, scope changed", mark: curationMark(curatePrompt, 7), latest: 8, calls: 1},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			mem := &fakeMemory{entries: map[memory.Scope][]entry.Entry{memory.ScopeProject: {
				{Slug: "a", Type: entry.TypeDecision, Title: "A", Body: "a"},
				{Slug: "b", Type: entry.TypeDecision, Title: "B", Body: "b"},
			}}}
			completer := &fakeCompleter{answer: `{"operations": []}`}
			cur := &fakeCuration{scopes: []memory.CurationScope{projectScope}, latest: tt.latest}
			r, marks := newCurationRunner(mem, completer, cur)
			marks["curate:/ctx/memory"] = tt.mark
			for range 2 {
				if err := r.run(t.Context(), Job{Source: SourceCurate}); err != nil {
					t.Fatal(err)
				}
			}
			if completer.calls() != tt.calls {
				t.Fatalf("the model was asked %d times in two runs, want %d", completer.calls(), tt.calls)
			}
		})
	}
}

func TestCurationDistillsArchivesAndReadsOldOutcomes(t *testing.T) {
	dir := t.TempDir()
	var archives []string
	for _, name := range []string{"a.md", "b.md", "c.md"} {
		path := filepath.Join(dir, name)
		notes := strings.Repeat("- An old decision that still holds.\n", 10)
		if err := os.WriteFile(path, []byte(notes), 0o600); err != nil {
			t.Fatal(err)
		}
		archives = append(archives, path)
	}
	mem := &fakeMemory{config: memory.Config{}}
	completer := &fakeCompleter{answer: `{"operations": []}`}
	cur := &fakeCuration{scopes: []memory.CurationScope{projectScope}, archives: archives}
	cur.outcomes = []memory.TaskOutcome{
		{TaskID: "t1", Title: "Ship", ProjectID: "p1", Text: longUserText},
		{TaskID: "t2", Title: "No project", Text: longUserText},
	}
	r, marks := newCurationRunner(mem, completer, cur)
	marks["task:t9"] = "x"
	if err := r.run(t.Context(), Job{Source: SourceCurate}); err != nil {
		t.Fatal(err)
	}
	if len(cur.distilled) != maxArchivesPerRun || len(completer.prompts) != 3 {
		t.Fatalf("distilled %v, %d prompts", cur.distilled, len(completer.prompts))
	}
	if !strings.Contains(completer.prompts[0], "<archived_notes>\n### notes\n- An old decision") ||
		!strings.Contains(completer.prompts[0], "Scopes you may write: project.") ||
		!strings.Contains(completer.prompts[2], "<task_outcome>") {
		t.Fatalf("prompts = %q", completer.prompts)
	}
	if err := r.run(t.Context(), Job{Source: SourceCurate}); err != nil || len(cur.distilled) != 3 ||
		len(completer.prompts) != 4 {
		t.Fatalf("second run: %v, distilled %v, %d prompts", err, cur.distilled, len(completer.prompts))
	}
}

func TestArchiveTurnsCutAtLineEnds(t *testing.T) {
	line := strings.Repeat("y", 99) + "\n"
	turns := archiveTurns(strings.Repeat(line, 100))
	if len(turns) != 3 {
		t.Fatalf("turns = %d", len(turns))
	}
	for _, turn := range turns {
		if len([]rune(turn.Text)) > archiveTurnRunes || !strings.HasSuffix(turn.Text, "\n") {
			t.Fatalf("turn of %d runes", len([]rune(turn.Text)))
		}
	}
}

func TestCurationThatHitsTheLimitLooksAgainNextRun(t *testing.T) {
	var entries []entry.Entry
	var ops []string
	for i := range maxCurateOperations {
		slug := fmt.Sprintf("entry-%d", i)
		entries = append(entries, entry.Entry{Slug: slug, Type: entry.TypeDecision, Title: "Long title…", Body: "B."})
		ops = append(ops, fmt.Sprintf(`{"action": "update", "scope": "project", "slug": %q, "type": "decision",
			"title": "Short", "body": "B."}`, slug))
	}
	mem := &fakeMemory{config: memory.Config{},
		entries: map[memory.Scope][]entry.Entry{memory.ScopeProject: entries}}
	completer := &fakeCompleter{answer: `{"operations": [` + strings.Join(ops, ",") + `]}`}
	cur := &fakeCuration{scopes: []memory.CurationScope{projectScope}, latest: 7}
	r, marks := newCurationRunner(mem, completer, cur)
	if err := r.run(t.Context(), Job{Source: SourceCurate}); err != nil {
		t.Fatal(err)
	}
	if len(mem.saved) != maxCurateOperations || marks["curate:/ctx/memory"] != "" {
		t.Fatalf("saved %d, marks %v", len(mem.saved), marks)
	}
}
