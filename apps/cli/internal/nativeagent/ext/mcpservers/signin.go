package mcpservers

import (
	"context"
	"errors"
	"fmt"

	"github.com/MichaelKinsy/PiG/coding/mcpext"

	"yishan/apps/cli/internal/nativeagent/mcpclient"
	"yishan/apps/cli/internal/platform/version"
)

var (
	// ErrUnknownServer is a server no configuration of the session's folder
	// names.
	ErrUnknownServer = errors.New("no such MCP server")
	// ErrNoOAuth is a server that does not sign in with OAuth: a stdio
	// server, or one that sends its own Authorization header.
	ErrNoOAuth = errors.New("the MCP server does not sign in with OAuth")
)

// SignIn signs in to a server of a session in cwd through the browser and
// stores the tokens, which the sessions connected to it pick up at their next
// turn. A project server must be approved first, since signing in sends
// requests to its URL.
func SignIn(ctx context.Context, deps Deps, cwd, name string, prompt mcpext.McpSignInPrompt) error {
	connection, err := oauthConnection(deps, cwd, name)
	if err != nil {
		return err
	}
	defer connection.Close()
	url := connection.OAuthURL()
	store, err := deps.Credentials.ForServer(name, url)
	if err != nil {
		return fmt.Errorf("MCP server %q: %w", name, err)
	}
	settings, err := connection.OAuthSettings()
	if err != nil {
		return fmt.Errorf("MCP server %q: %w", name, err)
	}
	err = mcpext.SignInMcpServer(ctx, mcpext.SignInOptions{
		ServerURL: url, Store: store, Settings: settings, Prompt: prompt, AppName: clientName,
	})
	if err != nil {
		return fmt.Errorf("sign in to MCP server %q: %w", name, err)
	}
	return nil
}

// CheckSignIn reports why SignIn cannot sign in to the server, before it
// starts: ErrUnknownServer, ErrNoOAuth, ErrNotApproved or a bad configuration.
func CheckSignIn(deps Deps, cwd, name string) error {
	connection, err := oauthConnection(deps, cwd, name)
	if err != nil {
		return err
	}
	connection.Close()
	return nil
}

// SignOut removes a server's stored sign-in and reports whether there was
// one. Sessions connected to the server keep their connection until it
// reconnects.
func SignOut(deps Deps, cwd, name string) (bool, error) {
	connection, err := oauthConnection(deps, cwd, name)
	if err != nil {
		return false, err
	}
	defer connection.Close()
	removed, err := deps.Credentials.Remove(name, connection.OAuthURL())
	if err != nil {
		return false, fmt.Errorf("sign out of MCP server %q: %w", name, err)
	}
	return removed, nil
}

// oauthConnection is an unconnected connection to the named server, for its
// OAuth URL and settings.
func oauthConnection(deps Deps, cwd, name string) (*mcpext.Connection, error) {
	entry, err := findEntry(deps, cwd, name)
	if err != nil {
		return nil, err
	}
	connection, err := mcpext.NewConnection(mcpext.ConnectionOptions{
		Entry: entry, Cwd: cwd, Credentials: deps.Credentials,
		ClientName: clientName, ClientVersion: version.Version,
	})
	if err != nil {
		return nil, fmt.Errorf("MCP server %q: %w", name, err)
	}
	if connection.OAuthURL() == "" {
		connection.Close()
		return nil, fmt.Errorf("MCP server %q: %w", name, ErrNoOAuth)
	}
	return connection, nil
}

// findEntry is the named server as a session in cwd would connect it.
func findEntry(deps Deps, cwd, name string) (mcpext.McpServerEntry, error) {
	for _, server := range mcpclient.Discover(deps.AgentDir, cwd).Servers {
		if server.Name == name {
			return entryFor(deps, server)
		}
	}
	return mcpext.McpServerEntry{}, fmt.Errorf("MCP server %q: %w", name, ErrUnknownServer)
}
