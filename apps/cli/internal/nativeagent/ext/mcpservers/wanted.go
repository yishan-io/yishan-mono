package mcpservers

import (
	"strings"

	pigmcp "github.com/MichaelKinsy/PiG/mcp"

	"yishan/apps/cli/internal/nativeagent/scope"
)

// toolPrefix starts the name of every MCP tool.
const toolPrefix = "mcp__"

// wantsServer reports whether a session connects the server: a session with
// no allowlist connects every server, but a subagent connects only those its
// allowlist names, so subagents do not start servers, such as one that drives
// the desktop, their role does not ask for. An allowlist names a server with
// one of its tools (mcp__docs__search) or a pattern that may match one
// (mcp__docs__*, mcp__*, *__search).
func wantsServer(sc scope.Scope, server string) bool {
	if sc.Tools == nil {
		return !sc.Subagent
	}
	namespace := Namespace(server) + "__"
	for _, entry := range sc.Tools {
		literal, _, pattern := strings.Cut(entry, "*")
		if strings.HasPrefix(literal, namespace) || pattern && strings.HasPrefix(namespace, literal) {
			return true
		}
	}
	return false
}

// Namespace starts the names of a server's tools, as PiG names them:
// mcp__<server> with "-" turned into "_".
func Namespace(server string) string { return pigmcp.McpNamespace(server) }

// IsToolName reports whether name is an MCP tool's or a pattern of them, which
// only a session that connected the server knows.
func IsToolName(name string) bool {
	return strings.HasPrefix(name, toolPrefix)
}
