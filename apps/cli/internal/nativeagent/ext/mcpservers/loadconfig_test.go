package mcpservers

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/MichaelKinsy/PiG/coding/extension"
	"github.com/MichaelKinsy/PiG/coding/mcpext"

	"yishan/apps/cli/internal/nativeagent/mcpclient"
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
	deps := NewDeps(agentDir)

	loaded := LoadConfig(deps, repo)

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
	loaded = LoadConfig(deps, repo)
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

	loaded := LoadConfig(NewDeps(agentDir), t.TempDir())

	if len(loaded.Servers) != 0 || len(loaded.Errors) != 1 || !strings.Contains(loaded.Errors[0], `"old"`) {
		t.Errorf("loaded = %+v", loaded)
	}
}
