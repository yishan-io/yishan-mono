package memory

import (
	"context"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/Pi-in-Go/PiG/ai"
	"github.com/Pi-in-Go/PiG/coding/extension"

	"yishan/apps/cli/internal/memory"
	"yishan/apps/cli/internal/memory/entry"
	"yishan/apps/cli/internal/nativeagent/scope"
	"yishan/apps/cli/internal/nativeagent/toolschema"
)

// schemas holds the tools' input schemas, one formatted JSON file per tool.
//
//go:embed schemas/*.json
var schemas embed.FS

// searchLimit is the number of search results when the call names none.
const searchLimit = 10

// saveGuidelines say when a fact is worth an entry.
var saveGuidelines = []string{
	"Use memory_save when the user states a decision, convention or preference that should outlive this " +
		"session, or when you find a non-obvious fact a future session would otherwise rediscover. Do not save " +
		"what the code, git history or .my-context documents already record, or what only matters to this task.",
	"One fact per entry. Search first: update an entry that covers the fact with slug, and name an entry the " +
		"new fact replaces with supersedes.",
	"Save to the user scope only what the user said about themselves; company or project facts never go there.",
}

type runner func(ctx context.Context, raw json.RawMessage) (string, any, error)

func (o *operations) tools() []extension.ToolDefinition {
	return []extension.ToolDefinition{
		define("memory_search", "Search Memory", "Search memory entries, .my-context documents and task "+
			"documents of this session's scopes.",
			"Use memory_search to find past decisions, conventions and preferences before reopening them.",
			[]string{"Search memory before you change structure, reopen a past decision or ask the user to " +
				"repeat history. Read an entry with memory_read and a document with read before relying on a " +
				"snippet."}, o.runSearch),
		define("memory_read", "Read Memory", "Read one memory entry in full.",
			"Use memory_read to read a memory entry the memory section or a search names.", nil, o.runRead),
		define("memory_save", "Save Memory", "Save one durable fact as a memory entry.",
			"Use memory_save to record a lasting decision, discovery, convention or user preference.",
			saveGuidelines, o.runSave),
	}
}

func define(
	name, label, description, snippet string, guidelines []string, run runner,
) extension.ToolDefinition {
	return extension.ToolDefinition{
		Name: name, Label: label, Description: description, PromptSnippet: snippet,
		PromptGuidelines: guidelines, Parameters: toolschema.Load(schemas, name),
		Execute: func(
			ctx context.Context, _ string, raw json.RawMessage, _ extension.AgentToolUpdateCallback,
		) (extension.AgentToolResult, error) {
			text, details, err := run(ctx, raw)
			if err != nil {
				return extension.AgentToolResult{}, fmt.Errorf("%s: %w", name, err)
			}
			return extension.AgentToolResult{
				Content: []ai.ToolResultMessageContent{ai.TextContent{Text: text}}, Details: details,
			}, nil
		},
	}
}

type searchInput struct {
	Query             string `json:"query"`
	Limit             int    `json:"limit"`
	IncludeSuperseded bool   `json:"includeSuperseded"`
}

func (o *operations) runSearch(ctx context.Context, raw json.RawMessage) (string, any, error) {
	in, err := decode[searchInput](raw)
	if err != nil {
		return "", nil, err
	}
	if in.Limit <= 0 {
		in.Limit = searchLimit
	}
	results, err := o.backend.Search(ctx, memory.SearchRequest{
		Query: in.Query, ProjectID: o.scope.ProjectID,
		RemoteHost: o.scope.RemoteHost, IncludeSuperseded: in.IncludeSuperseded, Limit: in.Limit,
	})
	o.record(ctx, memory.ToolSearch, len(results), err)
	if err != nil {
		return "", nil, err
	}
	return searchText(results), map[string]any{"query": in.Query, "results": results}, nil
}

type readInput struct {
	Slug  string       `json:"slug"`
	Scope memory.Scope `json:"scope"`
}

func (o *operations) runRead(ctx context.Context, raw json.RawMessage) (string, any, error) {
	in, err := decode[readInput](raw)
	if err != nil {
		return "", nil, err
	}
	target, err := o.target(in.Scope)
	if err != nil {
		return "", nil, err
	}
	found, err := o.backend.Get(ctx, target, in.Slug)
	o.record(ctx, memory.ToolRead, readCount(err), err)
	if err != nil {
		return "", nil, err
	}
	return entryText(found), entryDetails(target.Scope, found), nil
}

type saveInput struct {
	Type       entry.Type   `json:"type"`
	Title      string       `json:"title"`
	Body       string       `json:"body"`
	Scope      memory.Scope `json:"scope"`
	Slug       string       `json:"slug"`
	Supersedes string       `json:"supersedes"`
}

// runSave saves the entry and then supersedes the one it replaces, in one
// batch, so a single undo reverts both.
func (o *operations) runSave(ctx context.Context, raw json.RawMessage) (string, any, error) {
	in, err := decode[saveInput](raw)
	if err != nil {
		return "", nil, err
	}
	target, err := o.target(in.Scope)
	if err != nil {
		return "", nil, err
	}
	origin := memory.Origin{Actor: memory.ActorAgent, BatchID: memory.NewBatchID()}
	saved, err := o.backend.Save(ctx, memory.SaveRequest{
		Origin: origin, Target: target, Slug: in.Slug, Type: in.Type, Title: in.Title, Body: in.Body,
		Source: "agent",
	})
	if err != nil {
		o.record(ctx, memory.ToolSave, 0, err)
		return "", nil, err
	}
	o.record(ctx, memory.ToolSave, 1, nil)
	details := entryDetails(target.Scope, saved)
	text := fmt.Sprintf("Saved %s entry %s.", target.Scope, saved.Slug)
	if in.Supersedes != "" {
		if _, err := o.backend.Supersede(ctx, origin, target, in.Supersedes, saved.Slug); err != nil {
			return "", nil, fmt.Errorf("saved %s, but superseding %s failed: %w", saved.Slug, in.Supersedes, err)
		}
		details["superseded"] = in.Supersedes
		text += fmt.Sprintf(" It supersedes %s.", in.Supersedes)
	}
	return text, details, nil
}

// errNoProject answers a project-scope call in a session without a project.
var errNoProject = errors.New("this session has no project; use scope user")

// errNoUserScope answers a user-scope call on a remote host.
var errNoUserScope = errors.New("a remote host session has no user scope")

// target resolves a scope named by the model; empty means project.
func (o *operations) target(name memory.Scope) (memory.Target, error) {
	t := memory.Target{Scope: name, ProjectID: o.scope.ProjectID}
	switch name {
	case "", memory.ScopeProject:
		if o.scope.ProjectID == "" {
			return memory.Target{}, errNoProject
		}
		t.Scope = memory.ScopeProject
	case memory.ScopeUser:
		if o.scope.RemoteHost {
			return memory.Target{}, errNoUserScope
		}
	default:
		return memory.Target{}, fmt.Errorf("unknown scope %q", name)
	}
	return t, nil
}

func decode[T any](raw json.RawMessage) (T, error) {
	var in T
	if err := json.Unmarshal(raw, &in); err != nil {
		return in, fmt.Errorf("decode params: %w", err)
	}
	return in, nil
}

// Definitions lists the tools the extension registers, as a settings page
// shows them; they are not for running.
func Definitions() []extension.ToolDefinition { return (&operations{}).tools() }

// Tools are the memory tools over backend for a session of agent working in
// sc: its project and, unless it runs on a remote host, the user's own scope.
// The usage log names agent and sc's session.
func Tools(backend Backend, sc scope.Scope, agent string) []extension.ToolDefinition {
	return (&operations{backend: backend, scope: sc, agent: agent}).tools()
}

// readCount is a read's result count: 1 when it found the entry.
func readCount(err error) int {
	if err != nil {
		return 0
	}
	return 1
}

// Guide is the tools' prompt snippets and guidelines, for a client that gets
// them as instructions instead of in its system prompt. It leaves out the
// memory itself, which such a client gets by other means.
func Guide() string {
	var lines []string
	for _, definition := range Definitions() {
		lines = append(lines, definition.PromptSnippet)
		lines = append(lines, definition.PromptGuidelines...)
	}
	return "Memory:\n- " + strings.Join(lines, "\n- ")
}
