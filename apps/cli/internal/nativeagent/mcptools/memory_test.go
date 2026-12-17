package mcptools

import (
	"context"
	"encoding/json"
	"strings"
	"testing"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"yishan/apps/cli/internal/memory"
	"yishan/apps/cli/internal/memory/entry"
	"yishan/apps/cli/internal/memory/index"
	memorytool "yishan/apps/cli/internal/nativeagent/ext/memory"
	"yishan/apps/cli/internal/rpc"
)

// fakeMemoryDaemon answers the memory methods and records each call's params.
type fakeMemoryDaemon struct {
	params map[string]any
}

func (f *fakeMemoryDaemon) CallContext(_ context.Context, method string, params any, out any) error {
	f.params[method] = params
	var result any = memory.EntryView{Slug: "use-bun", Type: entry.TypeDecision, Title: "Use bun",
		Updated: "2026-12-08", Status: entry.StatusActive, Body: "Bun runs the scripts."}
	if method == rpc.MethodMemorySearch {
		result = []index.SearchResult{{Source: index.SourceEntry, Scope: "project", Slug: "use-bun",
			Title: "Use bun", Snippet: "bun over npm"}}
	}
	raw, _ := json.Marshal(result)
	return json.Unmarshal(raw, out)
}

func connectMemoryServer(t *testing.T, daemon *fakeMemoryDaemon, projectID string) *mcp.ClientSession {
	t.Helper()
	server := mcp.NewServer(&mcp.Implementation{Name: "yishan", Version: "test"}, nil)
	RegisterMemory(server, daemon, projectID)
	serverTransport, clientTransport := mcp.NewInMemoryTransports()
	if _, err := server.Connect(t.Context(), serverTransport, nil); err != nil {
		t.Fatal(err)
	}
	client := mcp.NewClient(&mcp.Implementation{Name: "client", Version: "test"}, nil)
	session, err := client.Connect(t.Context(), clientTransport, nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = session.Close() })
	return session
}

func callMemoryTool(t *testing.T, session *mcp.ClientSession, name string, args map[string]any) *mcp.CallToolResult {
	t.Helper()
	result, err := session.CallTool(t.Context(), &mcp.CallToolParams{Name: name, Arguments: args})
	if err != nil {
		t.Fatalf("%s: %v", name, err)
	}
	return result
}

func TestMCPServesTheYishanAgentsMemoryTools(t *testing.T) {
	session := connectMemoryServer(t, &fakeMemoryDaemon{params: map[string]any{}}, "p1")
	listed, err := session.ListTools(t.Context(), nil)
	if err != nil {
		t.Fatal(err)
	}
	served := map[string]*mcp.Tool{}
	for _, tool := range listed.Tools {
		served[tool.Name] = tool
	}
	for _, definition := range memorytool.Definitions() {
		tool := served[definition.Name]
		if tool == nil || tool.Description != definition.Description || tool.Title != definition.Label {
			t.Fatalf("tool %q = %+v, want the Yishan agent's definition", definition.Name, tool)
		}
	}
	if len(listed.Tools) != len(memorytool.Definitions()) {
		t.Fatalf("tools = %d, want %d", len(listed.Tools), len(memorytool.Definitions()))
	}
}

func TestMCPMemoryToolsCallTheDaemonInTheSessionsProject(t *testing.T) {
	daemon := &fakeMemoryDaemon{params: map[string]any{}}
	session := connectMemoryServer(t, daemon, "p1")

	found := callMemoryTool(t, session, "memory_search", map[string]any{"query": "bun"})
	if text := found.Content[0].(*mcp.TextContent).Text; !strings.Contains(text, "entry project: use-bun") {
		t.Fatalf("search text = %q", text)
	}
	search := daemon.params[rpc.MethodMemorySearch].(memory.SearchParams)
	if search.ProjectID != "p1" || search.RemoteHost || search.Limit != 10 {
		t.Fatalf("search params = %+v", search)
	}

	read := callMemoryTool(t, session, "memory_read", map[string]any{"slug": "use-bun"})
	if text := read.Content[0].(*mcp.TextContent).Text; !strings.Contains(text, "Bun runs the scripts.") {
		t.Fatalf("read text = %q", text)
	}

	callMemoryTool(t, session, "memory_save", map[string]any{
		"type": "decision", "title": "Use bun", "body": "Bun runs the scripts.", "supersedes": "use-npm",
	})
	saved := daemon.params[rpc.MethodMemorySave].(memory.SaveParams)
	if saved.Scope != memory.ScopeProject || saved.ProjectID != "p1" || saved.Actor != memory.ActorAgent ||
		saved.BatchID == "" {
		t.Fatalf("save params = %+v", saved)
	}
	superseded := daemon.params[rpc.MethodMemorySupersede].(memory.SupersedeParams)
	if superseded.BatchID != saved.BatchID || superseded.Slug != "use-npm" {
		t.Fatalf("supersede params = %+v, want the save's batch", superseded)
	}
}

func TestMCPMemoryWithoutAProjectOnlyTakesTheUserScope(t *testing.T) {
	daemon := &fakeMemoryDaemon{params: map[string]any{}}
	session := connectMemoryServer(t, daemon, "")
	result := callMemoryTool(t, session, "memory_save", map[string]any{
		"type": "decision", "title": "Use bun", "body": "Bun runs the scripts.",
	})
	if !result.IsError {
		t.Fatalf("project save without a project = %+v, want an error", result)
	}
	callMemoryTool(t, session, "memory_save", map[string]any{
		"type": "preference", "title": "Terse", "body": "Keep replies short.", "scope": "user",
	})
	if saved := daemon.params[rpc.MethodMemorySave].(memory.SaveParams); saved.Scope != memory.ScopeUser {
		t.Fatalf("save params = %+v", saved)
	}
}

func TestInstructionsTeachTheMemoryToolsButLeaveOutTheMemory(t *testing.T) {
	text := Instructions(true)
	if !strings.Contains(text, "Use memory_save") {
		t.Fatalf("instructions miss the memory guide:\n%s", text)
	}
	if strings.Contains(text, "Durable memory saved by Yishan") {
		t.Fatal("instructions repeat the memory the SessionStart hook injects")
	}
}

func TestMCPMemoryToolCallsAreRecordedForTheClaudeSession(t *testing.T) {
	t.Setenv(claudeSessionEnvKey, "claude-session")
	daemon := &fakeMemoryDaemon{params: map[string]any{}}
	session := connectMemoryServer(t, daemon, "p1")
	callMemoryTool(t, session, "memory_search", map[string]any{"query": "bun"})
	use := daemon.params[rpc.MethodMemoryRecordToolUse].(memory.RecordToolUseParams)
	if use.Agent != memory.AgentClaude || use.SessionID != "claude-session" || use.ProjectID != "p1" ||
		use.Tool != memory.ToolSearch || use.ResultCount != 1 {
		t.Fatalf("record params = %+v", use)
	}
}
