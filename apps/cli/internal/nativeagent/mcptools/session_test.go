package mcptools

import (
	"context"
	"encoding/json"
	"errors"
	"github.com/modelcontextprotocol/go-sdk/mcp"
	"os"
	"testing"
)

func TestSessionProjectIDPrefersTheEnvThenTheWorkspaceOfTheCWD(t *testing.T) {
	workspaces := []sessionWorkspace{
		{Path: "/repo", ProjectID: "primary"},
		{Path: "/repo/.worktrees/fix", ProjectID: "worktree"},
		{Path: "/other", ProjectID: "other"},
	}
	t.Setenv(ProjectIDEnvKey, "")
	for cwd, want := range map[string]string{
		"/repo/.worktrees/fix/src": "worktree",
		"/repo/src":                "primary",
		"/repository":              "",
		"/elsewhere":               "",
	} {
		if got := sessionProjectID(workspaces, cwd); got != want {
			t.Errorf("sessionProjectID(%s) = %q, want %q", cwd, got, want)
		}
	}
	t.Setenv(ProjectIDEnvKey, "from-env")
	if got := sessionProjectID(workspaces, "/repo"); got != "from-env" {
		t.Errorf("sessionProjectID with env = %q", got)
	}
}

func TestSessionWorkspaceIDPrefersTheEnvThenTheWorkspaceOfTheCWD(t *testing.T) {
	workspaces := []sessionWorkspace{
		{ID: "primary", Path: "/repo"},
		{ID: "worktree", Path: "/repo/.worktrees/fix"},
		{ID: "folder", Path: "/notes"},
	}
	t.Setenv(WorkspaceIDEnvKey, "")
	for cwd, want := range map[string]string{
		"/repo/.worktrees/fix/src": "worktree",
		"/repo/src":                "primary",
		"/notes":                   "folder",
		"/elsewhere":               "",
	} {
		if got := sessionWorkspaceID(workspaces, cwd); got != want {
			t.Errorf("sessionWorkspaceID(%s) = %q, want %q", cwd, got, want)
		}
	}
	t.Setenv(WorkspaceIDEnvKey, " from-env ")
	if got := sessionWorkspaceID(workspaces, "/repo/src"); got != "from-env" {
		t.Fatalf("with the env = %q, want from-env", got)
	}
}

type listCaller struct {
	workspaces []sessionWorkspace
	calls      int
}

func (c *listCaller) CallContext(_ context.Context, method string, _ any, out any) error {
	c.calls++
	encoded, err := json.Marshal(c.workspaces)
	if err != nil {
		return err
	}
	return json.Unmarshal(encoded, out)
}

func TestResolveSessionUsesTheDaemonWorkspacesOfTheCWD(t *testing.T) {
	cwd, err := os.Getwd()
	if err != nil {
		t.Fatal(err)
	}
	t.Setenv(ProjectIDEnvKey, "")
	t.Setenv(WorkspaceIDEnvKey, "")
	caller := &listCaller{workspaces: []sessionWorkspace{{ID: "w1", Path: cwd, ProjectID: "p1"}}}
	if got := ResolveSession(context.Background(), caller); got != (Session{ProjectID: "p1", WorkspaceID: "w1"}) {
		t.Fatalf("ResolveSession = %+v", got)
	}
	t.Setenv(ProjectIDEnvKey, "p-env")
	t.Setenv(WorkspaceIDEnvKey, "w-env")
	caller.calls = 0
	if got := ResolveSession(context.Background(), caller); got != (Session{ProjectID: "p-env", WorkspaceID: "w-env"}) ||
		caller.calls != 0 {
		t.Fatalf("ResolveSession with env = %+v, %d daemon calls", got, caller.calls)
	}
}

type projectsCaller struct {
	projects []map[string]any
	err      error
}

func (c projectsCaller) Call(_ string, _ any, out any) error {
	if c.err != nil {
		return c.err
	}
	*out.(*[]map[string]any) = c.projects
	return nil
}

func TestListProjects(t *testing.T) {
	if got := listProjects(projectsCaller{}); got.IsError || resultText0(got) != "No projects found." {
		t.Fatalf("empty = %+v", got)
	}
	got := listProjects(projectsCaller{projects: []map[string]any{{"id": "p1"}}})
	if got.IsError || resultText0(got) != "[\n  {\n    \"id\": \"p1\"\n  }\n]" {
		t.Fatalf("projects = %q", resultText0(got))
	}
	failed := listProjects(projectsCaller{err: errors.New("down")})
	if !failed.IsError || resultText0(failed) != "failed to list projects: down" {
		t.Fatalf("error = %+v", failed)
	}
}

func resultText0(result *mcp.CallToolResult) string {
	return result.Content[0].(*mcp.TextContent).Text
}
