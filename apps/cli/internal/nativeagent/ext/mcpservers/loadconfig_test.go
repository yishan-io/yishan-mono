package mcpservers

import (
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/MichaelKinsy/PiG/coding/extension"
	"github.com/MichaelKinsy/PiG/coding/mcpext"

	"yishan/apps/cli/internal/nativeagent/mcpclient"
	"yishan/apps/cli/internal/nativeagent/scope"
)

func write(t *testing.T, path, content string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
}

func entriesByName(entries []mcpext.McpServerEntry) map[string]mcpext.McpServerEntry {
	out := map[string]mcpext.McpServerEntry{}
	for _, entry := range entries {
		out[entry.Name] = entry
	}
	return out
}

func TestLoadConfig(t *testing.T) {
	agentDir := t.TempDir()
	repo := t.TempDir()
	write(t, filepath.Join(repo, ".git", "HEAD"), "ref: refs/heads/main\n")
	write(t, mcpclient.UserFile(agentDir), `{"mcpServers": {
		"plain": {"command": "run"},
		"searchable": {"command": "run", "exposure": "deferred"}
	}}`)
	write(t, filepath.Join(repo, ".mcp.json"), `{"mcpServers": {"proj": {"command": "proj-run"}}}`)
	deps := NewDeps(agentDir, nil, Builtins{})

	loaded := LoadConfig(deps, scope.Scope{CWD: repo})

	got := entriesByName(loaded.Servers)
	if len(got) != 2 {
		t.Fatalf("servers = %+v, want the user's two", loaded.Servers)
	}
	if got["plain"].Config.Exposure != extension.McpExposureDirect || got["plain"].Scope != "global" {
		t.Errorf("plain = %+v, want direct exposure by default", got["plain"])
	}
	if got["searchable"].Config.Exposure != extension.McpExposureDeferred {
		t.Errorf("searchable = %+v, want its own exposure kept", got["searchable"])
	}
	if len(loaded.Errors) != 1 || !strings.Contains(loaded.Errors[0], ErrNotApproved.Error()) {
		t.Errorf("errors = %v, want the project server waiting for approval", loaded.Errors)
	}

	project := mcpclient.Discover(agentDir, repo).Servers
	for _, server := range project {
		if server.Scope == mcpclient.ScopeProject {
			if err := deps.Approvals.Approve(server); err != nil {
				t.Fatal(err)
			}
		}
	}
	loaded = LoadConfig(deps, scope.Scope{CWD: repo})
	proj, ok := entriesByName(loaded.Servers)["proj"]
	if !ok || proj.Scope != "project" || proj.Source != filepath.Join(repo, ".mcp.json") || len(loaded.Errors) != 0 {
		t.Errorf("after approval: servers %+v, errors %v", loaded.Servers, loaded.Errors)
	}
}

func TestLoadConfig_ReportsBadFilesAndServers(t *testing.T) {
	agentDir := t.TempDir()
	write(
		t,
		mcpclient.UserFile(agentDir),
		`{"mcpServers": {"old": {"type": "sse", "url": "https://x.example.com/sse"}}}`,
	)

	loaded := LoadConfig(NewDeps(agentDir, nil, Builtins{}), scope.Scope{CWD: t.TempDir()})

	if len(loaded.Servers) != 0 || len(loaded.Errors) != 1 || !strings.Contains(loaded.Errors[0], `"old"`) {
		t.Errorf("loaded = %+v", loaded)
	}
}

// A subagent connects only the servers its allowlist names, and none without
// one; an unwanted server reports no error either.
func TestLoadConfig_SubagentConnectsNamedServers(t *testing.T) {
	agentDir := t.TempDir()
	write(t, mcpclient.UserFile(agentDir), `{"mcpServers": {
		"open-computer-use": {"command": "ocu"},
		"docs": {"command": "docs"},
		"old": {"type": "sse", "url": "https://x.example.com/sse"}
	}}`)
	deps := NewDeps(agentDir, nil, Builtins{})
	all := []string{"docs", "open-computer-use"}
	tests := []struct {
		name string
		sc   scope.Scope
		want []string
		// connectsOld is whether the session wants the server "old", which
		// reports its error when it does.
		connectsOld bool
	}{
		{"main session", scope.Scope{}, all, true},
		{"subagent with every tool", scope.Scope{Subagent: true}, nil, false},
		{
			"one tool",
			scope.Scope{Subagent: true, Tools: []string{"read", "mcp__docs__search"}},
			[]string{"docs"},
			false,
		},
		{"server pattern", scope.Scope{Subagent: true, Tools: []string{"mcp__open_computer_use__*"}},
			[]string{"open-computer-use"}, false},
		{"every server", scope.Scope{Subagent: true, Tools: []string{"mcp__*"}}, all, true},
		{"a tool of every server", scope.Scope{Subagent: true, Tools: []string{"mcp__*__search"}}, all, true},
		{"no MCP tools", scope.Scope{Subagent: true, Tools: []string{"read", "grep"}}, nil, false},
		{"main session allowlist", scope.Scope{Tools: []string{"mcp__docs__*"}}, []string{"docs"}, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			tt.sc.CWD = t.TempDir()
			loaded := LoadConfig(deps, tt.sc)
			var got []string
			for _, server := range loaded.Servers {
				got = append(got, server.Name)
			}
			if !slices.Equal(got, tt.want) {
				t.Errorf("servers = %v, want %v", got, tt.want)
			}
			if (len(loaded.Errors) == 1) != tt.connectsOld {
				t.Errorf("errors = %v", loaded.Errors)
			}
		})
	}
}

func TestLoadConfig_Builtins(t *testing.T) {
	agentDir := t.TempDir()
	builtins := map[string]json.RawMessage{"computer": json.RawMessage(`{"command": "/opt/ocu", "args": ["mcp"]}`)}
	deps := NewDeps(agentDir, nil, Builtins{Servers: func() map[string]json.RawMessage { return builtins }})

	main := entriesByName(LoadConfig(deps, scope.Scope{CWD: t.TempDir()}).Servers)
	entry := main["computer"]
	if entry.Config.Command != "/opt/ocu" || entry.Config.Exposure != extension.McpExposureDirect {
		t.Fatalf("computer = %+v, want the built-in with direct exposure", entry)
	}
	subagent := LoadConfig(deps, scope.Scope{CWD: t.TempDir(), Subagent: true}).Servers
	if len(subagent) != 0 {
		t.Fatalf("subagent servers = %+v, want none without an allowlist", subagent)
	}

	write(t, mcpclient.UserFile(agentDir), `{"mcpServers": {"computer": {"command": "mine"}}}`)
	if entry := entriesByName(LoadConfig(deps, scope.Scope{}).Servers)["computer"]; entry.Config.Command != "mine" {
		t.Fatalf("computer = %+v, want the user's server over the built-in", entry)
	}
}
