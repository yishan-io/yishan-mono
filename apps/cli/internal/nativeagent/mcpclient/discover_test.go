package mcpclient

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func writeFile(t *testing.T, path, content string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
}

func makeRepo(t *testing.T) string {
	t.Helper()
	root := t.TempDir()
	if err := os.Mkdir(filepath.Join(root, ".git"), 0o755); err != nil {
		t.Fatal(err)
	}
	return root
}

func byName(servers []Server) map[string]Server {
	out := map[string]Server{}
	for _, server := range servers {
		out[server.Name] = server
	}
	return out
}

func TestDiscover_MergesUserAndProject(t *testing.T) {
	agentDir := t.TempDir()
	repo := makeRepo(t)
	writeFile(t, UserFile(agentDir), `{"mcpServers": {
		"shared": {"command": "user-cmd"},
		"mine": {"url": "https://mine.example.com/mcp", "enabled": false}
	}}`)
	writeFile(t, filepath.Join(repo, ".mcp.json"), `{"mcpServers": {
		"shared": {"command": "project-cmd"},
		"broken": {"type": "stdio"}
	}}`)
	cwd := filepath.Join(repo, "sub", "dir")

	d := Discover(agentDir, cwd)

	if len(d.FileErrors) != 0 {
		t.Fatalf("file errors: %v", d.FileErrors)
	}
	got := byName(d.Servers)
	if len(got) != 3 || d.Servers[0].Name != "broken" {
		t.Fatalf("servers = %+v, want 3 sorted by name", d.Servers)
	}
	shared := got["shared"]
	if shared.Scope != ScopeProject || shared.Config.Command != "project-cmd" || shared.Fingerprint == "" {
		t.Errorf("shared = %+v, want the project's", shared)
	}
	mine := got["mine"]
	if mine.Scope != ScopeUser || mine.Config.Enabled == nil || *mine.Config.Enabled || !mine.Config.IsHTTP() {
		t.Errorf("mine = %+v", mine)
	}
	var invalid *InvalidError
	if !errors.As(got["broken"].Err, &invalid) {
		t.Errorf("broken err = %v, want InvalidError", got["broken"].Err)
	}
}

func TestDiscover_ReportsUnreadableFiles(t *testing.T) {
	agentDir := t.TempDir()
	writeFile(t, UserFile(agentDir), `{not json`)

	d := Discover(agentDir, t.TempDir())

	if len(d.FileErrors) != 1 || d.FileErrors[0].Path != UserFile(agentDir) || len(d.Servers) != 0 {
		t.Fatalf("discovery = %+v, want one file error and no servers", d)
	}
}

func TestFindProjectFile(t *testing.T) {
	repo := makeRepo(t)
	nested := filepath.Join(repo, "a", "b")
	writeFile(t, filepath.Join(repo, ".mcp.json"), `{}`)
	writeFile(t, filepath.Join(repo, "a", ".mcp.json"), `{}`)
	if err := os.MkdirAll(nested, 0o755); err != nil {
		t.Fatal(err)
	}
	if got := FindProjectFile(nested); got != filepath.Join(repo, "a", ".mcp.json") {
		t.Errorf("nested: %q, want the nearest file", got)
	}

	// Above the repository root is not the project.
	outer := t.TempDir()
	writeFile(t, filepath.Join(outer, ".mcp.json"), `{}`)
	inner := filepath.Join(outer, "repo")
	if err := os.MkdirAll(filepath.Join(inner, ".git"), 0o755); err != nil {
		t.Fatal(err)
	}
	if got := FindProjectFile(inner); got != "" {
		t.Errorf("repo below a configured dir: %q, want none", got)
	}

	// Outside a repository only cwd counts.
	plain := filepath.Join(outer, "plain")
	if err := os.MkdirAll(plain, 0o755); err != nil {
		t.Fatal(err)
	}
	if got := FindProjectFile(plain); got != "" {
		t.Errorf("outside a repo: %q, want none", got)
	}
	if got := FindProjectFile(outer); got != filepath.Join(outer, ".mcp.json") {
		t.Errorf("cwd itself: %q", got)
	}
}

func TestAddBuiltins_ConfiguredServerWins(t *testing.T) {
	agentDir := t.TempDir()
	writeFile(t, UserFile(agentDir), `{"mcpServers": {"taken": {"command": "user-cmd"}}}`)
	d := Discover(agentDir, "")

	d.AddBuiltins(map[string]json.RawMessage{
		"taken":   json.RawMessage(`{"command": "builtin-cmd"}`),
		"builtin": json.RawMessage(`{"command": "/opt/ocu", "args": ["mcp"]}`),
	})

	got := byName(d.Servers)
	if len(d.Servers) != 2 || d.Servers[0].Name != "builtin" {
		t.Fatalf("servers = %+v, want builtin and taken sorted", d.Servers)
	}
	if taken := got["taken"]; taken.Scope != ScopeUser || taken.Config.Command != "user-cmd" {
		t.Fatalf("taken = %+v, want the user's server", taken)
	}
	builtin := got["builtin"]
	if builtin.Scope != ScopeBuiltin || builtin.Err != nil || builtin.Config.Command != "/opt/ocu" {
		t.Fatalf("builtin = %+v, want the built-in server", builtin)
	}
}
