package service

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

func listMcp(t *testing.T, f *fixture, cwd string) map[string]McpServerInfo {
	t.Helper()
	out, err := f.service.McpListServers(t.Context(), AgentSessionMcpListServersParams{CWD: cwd})
	if err != nil {
		t.Fatal(err)
	}
	byName := map[string]McpServerInfo{}
	for _, server := range out.Servers {
		byName[server.Name] = server
	}
	return byName
}

// The user's servers are added, turned off and removed through the service.
func TestMcpServersAreEditedThroughTheService(t *testing.T) {
	f := newFixture(t)
	ctx := t.Context()
	if _, err := f.service.McpSaveServer(ctx, AgentSessionMcpSaveServerParams{
		Server: "docs", Config: json.RawMessage(`{"url": "https://docs.example.com/mcp"}`),
	}); err != nil {
		t.Fatal(err)
	}
	docs := listMcp(t, f, "")["docs"]
	if docs.Scope != "user" || docs.Transport != "http" || !docs.Enabled || !docs.Approved || !docs.UsesOAuth ||
		docs.SignedIn || docs.ToolPrefix != "mcp__docs__" {
		t.Fatalf("docs = %+v", docs)
	}

	if _, err := f.service.McpSetServerEnabled(ctx, AgentSessionMcpSetServerEnabledParams{Server: "docs"}); err != nil {
		t.Fatal(err)
	}
	if listMcp(t, f, "")["docs"].Enabled {
		t.Fatal("docs is still enabled")
	}

	out, err := f.service.McpRemoveServer(ctx, AgentSessionMcpServerParams{Server: "docs"})
	if err != nil || !out.Removed || len(listMcp(t, f, "")) != 0 {
		t.Fatalf("remove = %+v, %v", out, err)
	}
}

func TestMcpServerChangesAreChecked(t *testing.T) {
	f := newFixture(t)
	ctx := t.Context()
	_, err := f.service.McpSaveServer(ctx, AgentSessionMcpSaveServerParams{
		Server: "old", Config: json.RawMessage(`{"type": "sse", "url": "https://x.example.com/sse"}`),
	})
	if reason := reasonOf(t, err); reason != ReasonMcpInvalidConfig {
		t.Errorf("saving an invalid entry: reason = %s", reason)
	}
	_, err = f.service.McpSetServerEnabled(ctx, AgentSessionMcpSetServerEnabledParams{Server: "nope", Enabled: true})
	if reason := reasonOf(t, err); reason != ReasonMcpNotUserServer {
		t.Errorf("enabling an unknown server: reason = %s", reason)
	}
	_, err = f.service.McpApproveServer(ctx, AgentSessionMcpServerParams{Server: "nope", CWD: f.cwd})
	if reason := reasonOf(t, err); reason != ReasonMcpServerNotFound {
		t.Errorf("approving an unknown server: reason = %s", reason)
	}
	_, err = f.service.McpProbeServer(ctx, AgentSessionMcpServerParams{Server: "nope"})
	if reason := reasonOf(t, err); reason != ReasonMcpServerNotFound {
		t.Errorf("probing an unknown server: reason = %s", reason)
	}
}

// A project's server lists waiting for approval until it is approved.
func TestMcpProjectServersAreApproved(t *testing.T) {
	f := newFixture(t)
	if err := os.Mkdir(filepath.Join(f.cwd, ".git"), 0o755); err != nil {
		t.Fatal(err)
	}
	config := `{"mcpServers": {"proj": {"command": "run"}}}`
	if err := os.WriteFile(filepath.Join(f.cwd, ".mcp.json"), []byte(config), 0o600); err != nil {
		t.Fatal(err)
	}
	if proj := listMcp(t, f, f.cwd)["proj"]; proj.Scope != "project" || proj.Approved || proj.Transport != "stdio" {
		t.Fatalf("proj = %+v", proj)
	}
	if _, err := f.service.McpApproveServer(t.Context(), AgentSessionMcpServerParams{Server: "proj"}); reasonOf(
		t, err,
	) != ReasonInvalidParams {
		t.Fatalf("approving without a folder = %v", err)
	}

	if _, err := f.service.McpApproveServer(t.Context(), AgentSessionMcpServerParams{
		Server: "proj", CWD: f.cwd,
	}); err != nil {
		t.Fatal(err)
	}

	if !listMcp(t, f, f.cwd)["proj"].Approved {
		t.Fatal("proj is not approved")
	}
	if _, err := f.service.McpSetServerEnabled(t.Context(), AgentSessionMcpSetServerEnabledParams{
		Server: "proj",
	}); reasonOf(t, err) != ReasonMcpNotUserServer {
		t.Fatalf("turning off a project server = %v", err)
	}
}
