package mcptools

import (
	"context"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"yishan/apps/cli/internal/daemonclient"
	"yishan/apps/cli/internal/nativeagent/ext/workspace"
	"yishan/apps/cli/internal/nativeagent/scope"
)

// RegisterWorkspaces adds the Yishan agent's workspace tools, whose project
// and workspace ids default to projectID and workspaceID, calling the daemon
// over caller. Each workspace_create watches its creation on a connection of
// its own to the daemon at daemonURL; a call that carries a progress token
// gets each creation step as a progress notification.
func RegisterWorkspaces(server *mcp.Server, caller workspace.Caller, daemonURL, projectID, workspaceID string) {
	backend := workspace.RPCBackend{
		Caller: caller,
		Dial: func(ctx context.Context) (workspace.EventConn, error) {
			return daemonclient.NewPersistent(ctx, daemonURL)
		},
	}
	registerWorkspaces(server, backend, scope.Scope{ProjectID: projectID, WorkspaceID: workspaceID})
}

func registerWorkspaces(server *mcp.Server, backend workspace.RPCBackend, sc scope.Scope) {
	for _, definition := range workspace.Tools(backend, sc) {
		server.AddTool(&mcp.Tool{
			Name:        definition.Name,
			Title:       definition.Label,
			Description: definition.Description,
			InputSchema: definition.Parameters,
		}, toolHandler(definition))
	}
}
