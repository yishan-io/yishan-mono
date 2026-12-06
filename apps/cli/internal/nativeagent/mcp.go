package nativeagent

import (
	"context"

	"github.com/MichaelKinsy/PiG/coding/mcpext"

	"yishan/apps/cli/internal/nativeagent/ext/mcpservers"
)

// SignInMCP signs in to an MCP server of a session in cwd through the browser;
// the sessions connected to it pick up the sign-in at their next turn.
func (a *Agent) SignInMCP(ctx context.Context, cwd, server string, prompt mcpext.McpSignInPrompt) error {
	return mcpservers.SignIn(ctx, a.mcp, cwd, server, prompt)
}

// CheckSignInMCP reports why SignInMCP cannot sign in to the server.
func (a *Agent) CheckSignInMCP(cwd, server string) error {
	return mcpservers.CheckSignIn(a.mcp, cwd, server)
}

// SignOutMCP removes the stored sign-in of an MCP server of a session in cwd
// and reports whether there was one.
func (a *Agent) SignOutMCP(cwd, server string) (bool, error) {
	return mcpservers.SignOut(a.mcp, cwd, server)
}

// MCP is what the agent's MCP servers are configured and signed in with, for
// the settings to list and change them.
func (a *Agent) MCP() mcpservers.Deps { return a.mcp }
