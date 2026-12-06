package service

import (
	"net"
	"os"
	"path/filepath"
	"testing"
)

// writeMcpServers writes the user's mcp.json of the fixture's agent.
func writeMcpServers(t *testing.T, f *fixture, servers string) {
	t.Helper()
	path := filepath.Join(filepath.Dir(f.cwd), "agent", "mcp.json")
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(`{"mcpServers": {`+servers+`}}`), 0o600); err != nil {
		t.Fatal(err)
	}
}

// closedURL is the URL of a port nothing listens on.
func closedURL(t *testing.T) string {
	t.Helper()
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	url := "http://" + listener.Addr().String() + "/mcp"
	if err := listener.Close(); err != nil {
		t.Fatal(err)
	}
	return url
}

func TestMcpLoginRefusesServersThatCannotSignIn(t *testing.T) {
	f := newFixture(t)
	writeMcpServers(t, f, `"local": {"command": "run"}`)
	for server, want := range map[string]AgentSessionErrorReason{
		"local": ReasonMcpNoOAuth, "nope": ReasonMcpServerNotFound, " ": ReasonInvalidParams,
	} {
		_, err := f.service.startMcpLogin(newFakeLoginConnection(), AgentSessionMcpServerParams{Server: server})
		if reason := reasonOf(t, err); reason != want {
			t.Errorf("%q: reason = %s, want %s", server, reason, want)
		}
	}
	if _, err := f.service.McpLogout(t.Context(), AgentSessionMcpServerParams{Server: "local"}); reasonOf(
		t, err,
	) != ReasonMcpNoOAuth {
		t.Errorf("logout of a stdio server = %v", err)
	}
}

// An MCP sign-in reports like a provider's, naming the server; one to a
// server that cannot be reached ends failed.
func TestMcpLoginReportsThroughTheLoginEvents(t *testing.T) {
	f := newFixture(t)
	writeMcpServers(t, f, `"remote": {"url": "`+closedURL(t)+`"}`)
	conn := newFakeLoginConnection()

	result, err := f.service.startMcpLogin(conn, AgentSessionMcpServerParams{Server: "remote"})
	if err != nil {
		t.Fatal(err)
	}

	failed := conn.next(t, "failed")
	if failed.LoginID != result.LoginID || failed.McpServer != "remote" || failed.Event.Reason != "failed" {
		t.Fatalf("event = %+v", failed)
	}
	if out, err := f.service.McpLogout(t.Context(), AgentSessionMcpServerParams{Server: "remote"}); err != nil ||
		out.SignedOut {
		t.Fatalf("logout = %+v, %v, want nothing to remove", out, err)
	}
}
