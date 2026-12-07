package mcptools

import (
	"github.com/modelcontextprotocol/go-sdk/mcp"

	"yishan/apps/cli/internal/nativeagent/ext/pullrequest"
)

// RegisterPullRequests adds pr_watch, pr_unwatch and pr_feedback for workspaceID,
// recording tabID as the origin of pull requests they register, calling the
// daemon over caller. Without a workspace there are none.
func RegisterPullRequests(server *mcp.Server, caller pullrequest.Caller, workspaceID string, tabID string) {
	if workspaceID == "" {
		return
	}
	origin := pullrequest.Origin{WorkspaceID: workspaceID, TabID: tabID}
	for _, definition := range pullrequest.Tools(pullrequest.RPCBackend{Caller: caller}, origin) {
		server.AddTool(&mcp.Tool{
			Name:        definition.Name,
			Title:       definition.Label,
			Description: definition.Description,
			InputSchema: definition.Parameters,
		}, taskToolHandler(definition))
	}
}
