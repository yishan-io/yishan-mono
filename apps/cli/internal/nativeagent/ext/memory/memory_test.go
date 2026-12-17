package memory

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"

	"github.com/Pi-in-Go/PiG/ai"
	"github.com/Pi-in-Go/PiG/coding/extension"

	"yishan/apps/cli/internal/memory"
	"yishan/apps/cli/internal/memory/entry"
	"yishan/apps/cli/internal/memory/index"
	"yishan/apps/cli/internal/nativeagent/scope"
	"yishan/apps/cli/internal/nativeagent/toolschema"
)

// fakeBackend records the calls the tools make.
type fakeBackend struct {
	renders    int
	renderErr  error
	render     memory.RenderRequest
	search     memory.SearchRequest
	saved      memory.SaveRequest
	superseded struct {
		origin   memory.Origin
		slug, by string
	}
	uses []memory.ToolUse
}

func (f *fakeBackend) RecordToolUse(_ context.Context, use memory.ToolUse) error {
	f.uses = append(f.uses, use)
	return nil
}

func (f *fakeBackend) RenderContent(_ context.Context, req memory.RenderRequest) (string, error) {
	f.renders++
	f.render = req
	if f.renderErr != nil {
		return "", f.renderErr
	}
	return "- Use bun (project: use-bun)", nil
}

func (f *fakeBackend) Search(_ context.Context, req memory.SearchRequest) ([]index.SearchResult, error) {
	f.search = req
	return []index.SearchResult{
		{Source: index.SourceEntry, Scope: "project", Slug: "use-bun", Title: "Use bun", Snippet: "bun  over\nnpm"},
		{Source: index.SourceDoc, Path: "/ctx/architecture/flows/memory.md"},
	}, nil
}

func (f *fakeBackend) Get(_ context.Context, t memory.Target, slug string) (entry.Entry, error) {
	if t.Scope != memory.ScopeProject || slug != "use-bun" {
		return entry.Entry{}, entry.ErrNotFound
	}
	return entry.Entry{Slug: slug, Type: entry.TypeDecision, Title: "Use bun", Updated: "2026-12-04",
		Status: entry.StatusActive, Body: "Bun runs the scripts."}, nil
}

func (f *fakeBackend) Save(_ context.Context, req memory.SaveRequest) (entry.Entry, error) {
	f.saved = req
	return entry.Entry{Slug: "use-bun-2", Type: req.Type, Title: req.Title, Body: req.Body,
		Status: entry.StatusActive}, nil
}

func (f *fakeBackend) Supersede(_ context.Context, origin memory.Origin, _ memory.Target, slug, by string) (
	entry.Entry, error) {
	f.superseded.origin, f.superseded.slug, f.superseded.by = origin, slug, by
	return entry.Entry{}, nil
}

func run(t *testing.T, o *operations, name string, args map[string]any) (string, map[string]any, error) {
	t.Helper()
	raw, err := json.Marshal(args)
	if err != nil {
		t.Fatal(err)
	}
	for _, tool := range o.tools() {
		if tool.Name != name {
			continue
		}
		result, err := tool.Execute(t.Context(), "call", raw, nil)
		if err != nil {
			return "", nil, err
		}
		details, _ := result.Details.(map[string]any)
		return result.Content[0].(ai.TextContent).Text, details, nil
	}
	t.Fatalf("no tool %s", name)
	return "", nil, nil
}

func TestToolsHaveTheirSchemas(t *testing.T) {
	var names []string
	for _, definition := range (&operations{}).tools() {
		names = append(names, definition.Name)
	}
	if err := toolschema.Check(schemas, names); err != nil {
		t.Fatal(err)
	}
	if got := strings.Join(names, " "); got != "memory_search memory_read memory_save" {
		t.Fatalf("tools = %s", got)
	}
}

func TestSearchUsesTheSessionScopes(t *testing.T) {
	backend := &fakeBackend{}
	o := &operations{backend: backend, scope: scope.Scope{ProjectID: "p1", RemoteHost: true}}
	text, details, err := run(t, o, "memory_search", map[string]any{"query": "bun"})
	if err != nil {
		t.Fatal(err)
	}
	want := memory.SearchRequest{Query: "bun", ProjectID: "p1", RemoteHost: true, Limit: searchLimit}
	if backend.search != want {
		t.Fatalf("search = %+v", backend.search)
	}
	wantText := "- entry project: use-bun — Use bun\n  bun over npm\n- document /ctx/architecture/flows/memory.md"
	if text != wantText || details["query"] != "bun" {
		t.Fatalf("text = %q, details = %v", text, details)
	}
}

func TestReadShowsTheEntry(t *testing.T) {
	o := &operations{backend: &fakeBackend{}, scope: scope.Scope{ProjectID: "p1"}}
	text, details, err := run(t, o, "memory_read", map[string]any{"slug": "use-bun"})
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(text, "# Use bun\n\nuse-bun, decision, updated 2026-12-04\n\nBun runs") ||
		details["scope"] != memory.ScopeProject {
		t.Fatalf("text = %q, details = %v", text, details)
	}
	if _, _, err := run(t, o, "memory_read", map[string]any{"slug": "missing"}); !errors.Is(err, entry.ErrNotFound) {
		t.Fatalf("missing entry: %v", err)
	}
}

func TestSaveSupersedesInTheSameBatch(t *testing.T) {
	backend := &fakeBackend{}
	o := &operations{backend: backend, scope: scope.Scope{ProjectID: "p1"}}
	text, details, err := run(t, o, "memory_save", map[string]any{
		"type": "decision", "title": "Use bun", "body": "Bun runs the scripts.", "supersedes": "use-npm",
	})
	if err != nil {
		t.Fatal(err)
	}
	saved := backend.saved
	if saved.Origin.Actor != memory.ActorAgent || saved.Origin.BatchID == "" ||
		saved.Target != (memory.Target{Scope: memory.ScopeProject, ProjectID: "p1"}) {
		t.Fatalf("saved = %+v", saved)
	}
	if backend.superseded.origin != saved.Origin || backend.superseded.slug != "use-npm" ||
		backend.superseded.by != "use-bun-2" {
		t.Fatalf("superseded = %+v", backend.superseded)
	}
	if text != "Saved project entry use-bun-2. It supersedes use-npm." || details["superseded"] != "use-npm" {
		t.Fatalf("text = %q, details = %v", text, details)
	}
}

func TestScopesTheSessionDoesNotHaveAreRefused(t *testing.T) {
	for name, test := range map[string]struct {
		scope scope.Scope
		args  map[string]any
		want  error
	}{
		"project without a project": {scope.Scope{}, map[string]any{"slug": "a"}, errNoProject},
		"user on a remote host": {scope.Scope{ProjectID: "p1", RemoteHost: true},
			map[string]any{"slug": "a", "scope": "user"}, errNoUserScope},
	} {
		o := &operations{backend: &fakeBackend{}, scope: test.scope}
		if _, _, err := run(t, o, "memory_read", test.args); !errors.Is(err, test.want) {
			t.Errorf("%s: %v", name, err)
		}
	}
}

func TestMemorySectionIsRenderedOnce(t *testing.T) {
	backend := &fakeBackend{renderErr: errors.New("db busy")}
	o := &operations{backend: backend, scope: scope.Scope{ProjectID: "p1"}}
	start := func() ai.OrderedSections {
		options := &extension.BuildSystemPromptOptions{}
		ctx := extension.WithBeforeAgentStartOptions(t.Context(), options)
		if _, err := o.beforeAgentStart(ctx, extension.BeforeAgentStartEvent{}); err != nil {
			t.Fatal(err)
		}
		if options.Sections == nil {
			return nil
		}
		return *options.Sections
	}
	if sections := start(); len(sections) != 0 {
		t.Fatalf("a failed render added %v", sections)
	}
	backend.renderErr = nil
	for range 2 {
		sections := start()
		if len(sections) != 1 || sections[0].Name != SectionName ||
			*sections[0].Value != "- Use bun (project: use-bun)" {
			t.Fatalf("sections = %+v", sections)
		}
	}
	if backend.renders != 2 || backend.render != (memory.RenderRequest{ProjectID: "p1"}) {
		t.Fatalf("renders = %d, last = %+v", backend.renders, backend.render)
	}
}

func TestToolCallsAreRecordedForTheSession(t *testing.T) {
	backend := &fakeBackend{}
	o := &operations{backend: backend, scope: scope.Scope{ProjectID: "p1", SessionID: "s1"}, agent: "ys"}
	_, _, _ = run(t, o, "memory_search", map[string]any{"query": "bun"})
	_, _, _ = run(t, o, "memory_read", map[string]any{"slug": "missing"})
	_, _, _ = run(t, o, "memory_save", map[string]any{"type": "decision", "title": "Use bun", "body": "b"})
	caller := memory.Caller{Agent: "ys", SessionID: "s1"}
	want := []memory.ToolUse{
		{Caller: caller, ProjectID: "p1", Tool: memory.ToolSearch, ResultCount: 2},
		{Caller: caller, ProjectID: "p1", Tool: memory.ToolRead, Failed: true},
		{Caller: caller, ProjectID: "p1", Tool: memory.ToolSave, ResultCount: 1},
	}
	if len(backend.uses) != len(want) {
		t.Fatalf("uses = %+v", backend.uses)
	}
	for i := range want {
		if backend.uses[i] != want[i] {
			t.Errorf("use %d = %+v, want %+v", i, backend.uses[i], want[i])
		}
	}

	_, _, _ = run(t, &operations{backend: backend, scope: scope.Scope{ProjectID: "p1"}}, "memory_search",
		map[string]any{"query": "bun"})
	if len(backend.uses) != len(want) {
		t.Fatalf("a session without an agent was recorded: %+v", backend.uses[len(want):])
	}
}

func TestTheMemorySectionNamesItsSession(t *testing.T) {
	backend := &fakeBackend{}
	o := &operations{backend: backend, scope: scope.Scope{ProjectID: "p1", SessionID: "s1"}, agent: "ys"}
	_ = o.memorySection(t.Context())
	if backend.render.Caller != (memory.Caller{Agent: "ys", SessionID: "s1"}) {
		t.Fatalf("render = %+v", backend.render)
	}
}
