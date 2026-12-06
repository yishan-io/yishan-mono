package mcpservers_test

import (
	"errors"
	"path/filepath"
	"slices"
	"testing"

	"yishan/apps/cli/internal/nativeagent/ext/mcpservers"
)

func TestProbeServerListsTools(t *testing.T) {
	agent, _ := newAgent(t, map[string]any{"local-server": localServer(t)}, nil)

	probe, err := mcpservers.ProbeServer(t.Context(), agent.MCP(), "", "local-server")

	if err != nil || probe.State != "connected" || probe.Error != "" {
		t.Fatalf("probe = %+v, %v", probe, err)
	}
	var names []string
	for _, tool := range probe.Tools {
		names = append(names, tool.ToolName)
	}
	slices.Sort(names)
	if !slices.Equal(names, []string{"mcp__local_server__echo", "mcp__local_server__snapshot"}) {
		t.Errorf("tools = %v", names)
	}
}

// A server that needs a sign-in reports so, and once signed in lists as
// signed in.
func TestOAuthServerStates(t *testing.T) {
	server := startOAuthServer(t)
	agent, _ := newAgent(t, map[string]any{"secure": map[string]any{"url": server.origin + "/mcp"}}, nil)
	deps := agent.MCP()

	probe, err := mcpservers.ProbeServer(t.Context(), deps, "", "secure")
	if err != nil || probe.State != "needs-auth" {
		t.Fatalf("probe before sign-in = %+v, %v", probe, err)
	}
	if listed, _ := mcpservers.ListServers(deps, ""); len(listed) != 1 || !listed[0].UsesOAuth || listed[0].SignedIn {
		t.Fatalf("listed before sign-in = %+v", listed)
	}

	if err := agent.SignInMCP(t.Context(), "", "secure", newBrowser()); err != nil {
		t.Fatal(err)
	}

	if listed, _ := mcpservers.ListServers(deps, ""); len(listed) != 1 || !listed[0].SignedIn {
		t.Fatalf("listed after sign-in = %+v", listed)
	}
	if probe, err := mcpservers.ProbeServer(t.Context(), deps, "", "secure"); err != nil || probe.State != "connected" {
		t.Fatalf("probe after sign-in = %+v, %v", probe, err)
	}
}

// A project server is neither probed nor signed in to before approval.
func TestProjectServersWaitForApproval(t *testing.T) {
	agent, root := newAgent(t, map[string]any{}, nil)
	project := filepath.Join(root, "project")
	writeProjectServers(t, project, map[string]any{"proj": localServer(t)})
	deps := agent.MCP()

	if _, err := mcpservers.ProbeServer(
		t.Context(),
		deps,
		project,
		"proj",
	); !errors.Is(
		err,
		mcpservers.ErrNotApproved,
	) {
		t.Fatalf("probe = %v, want ErrNotApproved", err)
	}
	if err := mcpservers.ApproveServer(deps, project, "proj"); err != nil {
		t.Fatal(err)
	}
	if probe, err := mcpservers.ProbeServer(
		t.Context(),
		deps,
		project,
		"proj",
	); err != nil ||
		probe.State != "connected" {
		t.Fatalf("probe after approval = %+v, %v", probe, err)
	}
	if err := mcpservers.RevokeServer(deps, project, "proj"); err != nil {
		t.Fatal(err)
	}
	if listed, _ := mcpservers.ListServers(deps, project); len(listed) != 1 || listed[0].Approved {
		t.Fatalf("listed after revoking = %+v", listed)
	}
}
