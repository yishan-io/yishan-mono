package mcpclient

import (
	"encoding/json"
	"testing"
)

func projectServer(file, command string) Server {
	raw, err := json.Marshal(map[string]any{"command": command})
	if err != nil {
		panic(err)
	}
	return parseServer("tool", ScopeProject, file, raw)
}

func approved(t *testing.T, a *Approvals, server Server) bool {
	t.Helper()
	ok, err := a.Approved(server)
	if err != nil {
		t.Fatal(err)
	}
	return ok
}

func TestApprovals(t *testing.T) {
	a := NewApprovals(t.TempDir())
	server := projectServer("/repo/.mcp.json", "run")

	if approved(t, a, server) {
		t.Fatal("a project server is approved before the user approves it")
	}
	if !approved(t, a, Server{Name: "u", Scope: ScopeUser}) {
		t.Fatal("a user server needs no approval")
	}
	if err := a.Approve(server); err != nil {
		t.Fatal(err)
	}
	if !approved(t, a, server) {
		t.Fatal("not approved after Approve")
	}
	if approved(t, a, projectServer("/repo/.mcp.json", "run --other")) {
		t.Error("a changed command keeps the approval")
	}
	if approved(t, a, projectServer("/other/.mcp.json", "run")) {
		t.Error("an approval carries over to another project")
	}

	// Approving again replaces the entry rather than adding one.
	if err := a.Approve(server); err != nil {
		t.Fatal(err)
	}
	if err := a.Revoke(server.File, server.Name); err != nil {
		t.Fatal(err)
	}
	if approved(t, a, server) {
		t.Error("still approved after Revoke")
	}
}

func TestApprove_RefusesInvalidServer(t *testing.T) {
	a := NewApprovals(t.TempDir())
	server := parseServer("tool", ScopeProject, "/repo/.mcp.json", json.RawMessage(`{"type": "sse", "url": "u"}`))
	if server.Err == nil {
		t.Fatal("a legacy SSE server parsed")
	}
	if err := a.Approve(server); err == nil {
		t.Fatal("approved a server whose settings are invalid")
	}
}
