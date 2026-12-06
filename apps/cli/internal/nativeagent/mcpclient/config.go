// Package mcpclient decides which MCP servers a Yishan agent session uses:
// the user's servers and, once the user approved them, the project's. PiG's
// MCP extension (coding/mcpext) connects them and registers their tools.
//
// Configuration uses the `mcpServers` shape other MCP clients share. The
// user's servers live in mcp.json in the agent home, as PiG reads them; a
// project's live in the .mcp.json Claude Code reads, at the project root,
// rather than in PiG's per-project directory.
package mcpclient

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"regexp"

	"github.com/MichaelKinsy/PiG/coding/extension"
)

// serverNamePattern is what a server name may contain: it becomes part of
// tool names (mcp__<server>__<tool>).
var serverNamePattern = regexp.MustCompile(`^[A-Za-z0-9_-]+$`)

// ValidateName checks that name can name a server.
func ValidateName(name string) error {
	if !serverNamePattern.MatchString(name) {
		return &InvalidError{Server: name, Reason: "a name may only contain letters, digits, '_' and '-'"}
	}
	return nil
}

// ValidateUserConfig checks a server's entry for the user's file, as
// sessions would read it.
func ValidateUserConfig(name string, raw json.RawMessage) error {
	_, err := parseConfig(name, ScopeUser, raw)
	return err
}

// parseConfig validates one server's settings as PiG reads them. A project
// may not name a login provider whose token the server would receive.
func parseConfig(name string, scope Scope, raw json.RawMessage) (extension.McpServerConfig, error) {
	if err := ValidateName(name); err != nil {
		return extension.McpServerConfig{}, err
	}
	config, message := extension.ValidateMcpServerConfig(name, raw)
	if message != "" {
		return extension.McpServerConfig{}, &InvalidError{Server: name, Reason: message}
	}
	if scope == ScopeProject && config.Auth != nil {
		return extension.McpServerConfig{}, &InvalidError{
			Server: name, Reason: "auth is only allowed in the user's mcp.json",
		}
	}
	return config, nil
}

// presentationKeys change how the agent shows a server, not what it runs or
// reaches, so changing them keeps a project server's approval.
var presentationKeys = []string{"enabled", "exposure", "toolExposure", "description", "timeout"}

// fingerprint identifies what a server runs or reaches: its settings as
// written, variables unexpanded, without the presentation keys.
func fingerprint(raw json.RawMessage) string {
	var fields map[string]any
	if err := json.Unmarshal(raw, &fields); err != nil {
		// Only a server whose settings parsed is fingerprinted.
		panic(fmt.Sprintf("mcpclient: fingerprint of invalid settings: %v", err))
	}
	for _, key := range presentationKeys {
		delete(fields, key)
	}
	// json.Marshal sorts map keys, so equal settings encode equally.
	encoded, err := json.Marshal(fields)
	if err != nil {
		panic(fmt.Sprintf("mcpclient: encode fingerprint: %v", err))
	}
	sum := sha256.Sum256(encoded)
	return hex.EncodeToString(sum[:])
}
