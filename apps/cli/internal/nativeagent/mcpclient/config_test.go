package mcpclient

import (
	"encoding/json"
	"errors"
	"testing"
)

func TestParseConfig(t *testing.T) {
	tests := []struct {
		name    string
		server  string
		scope   Scope
		raw     string
		wantErr bool
	}{
		{name: "stdio", raw: `{"command": "npx", "args": ["-y", "pkg"]}`},
		{name: "http", raw: `{"url": "https://example.com/mcp"}`},
		{name: "user auth provider", raw: `{"url": "https://example.com/mcp", "auth": {"provider": "github"}}`},
		{name: "project auth provider", scope: ScopeProject, wantErr: true,
			raw: `{"url": "https://example.com/mcp", "auth": {"provider": "github"}}`},
		{name: "legacy sse", raw: `{"type": "sse", "url": "https://example.com/sse"}`, wantErr: true},
		{name: "nothing to run", raw: `{"args": ["x"]}`, wantErr: true},
		{name: "bad name", server: "a b", raw: `{"command": "x"}`, wantErr: true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			server, scope := tt.server, tt.scope
			if server == "" {
				server = "s"
			}
			if scope == "" {
				scope = ScopeUser
			}
			config, err := parseConfig(server, scope, json.RawMessage(tt.raw))
			if tt.wantErr {
				var invalid *InvalidError
				if !errors.As(err, &invalid) {
					t.Fatalf("err = %v, want InvalidError", err)
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			if config.Command == "" && config.URL == "" {
				t.Errorf("config = %+v, want its command or url", config)
			}
		})
	}
}

func TestFingerprint_ChangesWithWhatRunsOnly(t *testing.T) {
	base := fingerprint(json.RawMessage(`{"command": "npx", "args": ["a"], "env": {"K": "v"}}`))
	reordered := fingerprint(json.RawMessage(`{"env": {"K": "v"}, "args": ["a"], "command": "npx",
		"enabled": false, "exposure": "direct", "description": "d", "timeout": 5}`))
	if base != reordered {
		t.Error("key order or presentation keys changed the fingerprint")
	}
	for name, raw := range map[string]string{
		"args":    `{"command": "npx", "args": ["b"], "env": {"K": "v"}}`,
		"env":     `{"command": "npx", "args": ["a"], "env": {"K": "w"}}`,
		"command": `{"command": "uvx", "args": ["a"], "env": {"K": "v"}}`,
	} {
		if fingerprint(json.RawMessage(raw)) == base {
			t.Errorf("changing %s kept the fingerprint", name)
		}
	}
}
