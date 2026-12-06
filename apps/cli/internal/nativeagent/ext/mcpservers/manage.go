package mcpservers

import (
	"encoding/json"
	"errors"
	"fmt"

	"github.com/MichaelKinsy/PiG/coding/mcpext"

	"yishan/apps/cli/internal/nativeagent/mcpclient"
	"yishan/apps/cli/internal/platform/version"
)

// ErrNotUserServer is a change to a server the user's mcp.json does not
// define: a project's servers are changed in the project.
var ErrNotUserServer = errors.New("the user's mcp.json does not define the MCP server")

// ServerInfo is a configured server as the settings show it.
type ServerInfo struct {
	mcpclient.Server
	// Approved is whether sessions connect it: a user server always is.
	Approved bool
	// UsesOAuth is whether the server signs in with OAuth.
	UsesOAuth bool
	// SignedIn is whether a sign-in is stored for it.
	SignedIn bool
}

// ListServers lists the servers a session in cwd is configured with, and the
// configuration files that cannot be read.
func ListServers(deps Deps, cwd string) ([]ServerInfo, []error) {
	discovery := mcpclient.Discover(deps.AgentDir, cwd)
	var errs []error
	for _, fileErr := range discovery.FileErrors {
		errs = append(errs, fileErr)
	}
	servers := make([]ServerInfo, 0, len(discovery.Servers))
	for _, server := range discovery.Servers {
		info := ServerInfo{Server: server}
		if server.Err == nil {
			approved, err := deps.Approvals.Approved(server)
			if err != nil {
				errs = append(errs, err)
			}
			info.Approved = approved
			info.UsesOAuth, info.SignedIn = signInState(deps, server, cwd)
		}
		servers = append(servers, info)
	}
	return servers, errs
}

// signInState is whether the server signs in with OAuth and has a sign-in.
func signInState(deps Deps, server mcpclient.Server, cwd string) (usesOAuth, signedIn bool) {
	entry := mcpext.McpServerEntry{Name: server.Name, Config: server.Config, Source: server.File}
	connection, err := mcpext.NewConnection(mcpext.ConnectionOptions{
		Entry: entry, Cwd: cwd, Credentials: deps.Credentials, ClientName: clientName, ClientVersion: version.Version,
	})
	if err != nil {
		return false, false
	}
	defer connection.Close()
	url := connection.OAuthURL()
	if url == "" {
		return false, false
	}
	return true, deps.Credentials.Tokens(server.Name, url) != nil
}

// SaveServer adds the server to the user's mcp.json, or replaces its entry,
// once the entry is valid. Other content of the file is kept.
func SaveServer(deps Deps, name string, config json.RawMessage) error {
	if err := mcpclient.ValidateUserConfig(name, config); err != nil {
		return err
	}
	if _, err := mcpext.AddMcpServerConfigJSON(mcpclient.UserFile(deps.AgentDir), name, config); err != nil {
		return fmt.Errorf("save MCP server %q: %w", name, err)
	}
	return nil
}

// RemoveServer removes the server from the user's mcp.json and reports
// whether the file defined it.
func RemoveServer(deps Deps, name string) (bool, error) {
	removed, err := mcpext.RemoveMcpServerConfig(mcpclient.UserFile(deps.AgentDir), name)
	if err != nil {
		return false, fmt.Errorf("remove MCP server %q: %w", name, err)
	}
	return removed, nil
}

// SetServerEnabled turns a server of the user's mcp.json on or off.
func SetServerEnabled(deps Deps, name string, enabled bool) error {
	if !definesServer(deps, name) {
		return fmt.Errorf("MCP server %q: %w", name, ErrNotUserServer)
	}
	path := mcpclient.UserFile(deps.AgentDir)
	if err := mcpext.UpdateMcpServerConfig(path, name, mcpext.McpServerConfigPatch{Enabled: &enabled}); err != nil {
		return fmt.Errorf("update MCP server %q: %w", name, err)
	}
	return nil
}

// definesServer reports whether the user's mcp.json defines the server.
func definesServer(deps Deps, name string) bool {
	for _, server := range mcpclient.Discover(deps.AgentDir, "").Servers {
		if server.Name == name {
			return true
		}
	}
	return false
}

// ApproveServer lets sessions in cwd connect the project's server as it is
// configured now; RevokeServer takes that back.
func ApproveServer(deps Deps, cwd, name string) error {
	server, err := projectServer(deps, cwd, name)
	if err != nil {
		return err
	}
	return deps.Approvals.Approve(server)
}

// RevokeServer stops sessions in cwd from connecting the project's server.
func RevokeServer(deps Deps, cwd, name string) error {
	server, err := projectServer(deps, cwd, name)
	if err != nil {
		return err
	}
	return deps.Approvals.Revoke(server.File, server.Name)
}

func projectServer(deps Deps, cwd, name string) (mcpclient.Server, error) {
	for _, server := range mcpclient.Discover(deps.AgentDir, cwd).Servers {
		if server.Name == name && server.Scope == mcpclient.ScopeProject {
			return server, nil
		}
	}
	return mcpclient.Server{}, fmt.Errorf("project MCP server %q: %w", name, ErrUnknownServer)
}
