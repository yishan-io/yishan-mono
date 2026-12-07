package mcptools

import (
	"github.com/modelcontextprotocol/go-sdk/mcp"

	"yishan/apps/cli/internal/nativeagent/ext/pullrequest"
)

// RegisterPullRequests adds pr_feedback for workspaceID, calling the daemon
// over caller. Without a workspace there is none.
func RegisterPullRequests(server *mcp.Server, caller pullrequest.Caller, workspaceID string) {
	if workspaceID == "" {
		return
	}
	origin := pullrequest.Origin{WorkspaceID: workspaceID}
	for _, definition := range pullrequest.Tools(pullrequest.RPCBackend{Caller: caller}, origin) {
		server.AddTool(&mcp.Tool{
			Name:        definition.Name,
			Title:       definition.Label,
			Description: definition.Description,
			InputSchema: definition.Parameters,
		}, taskToolHandler(definition))
	}
}
