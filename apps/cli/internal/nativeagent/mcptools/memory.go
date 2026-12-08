package mcptools

import (
	"github.com/modelcontextprotocol/go-sdk/mcp"

	memorytool "yishan/apps/cli/internal/nativeagent/ext/memory"
	"yishan/apps/cli/internal/nativeagent/scope"
)

// RegisterMemory adds the Yishan agent's memory tools for a local session in
// projectID (only the user scope when empty), calling the daemon over caller.
// Saves record the agent as their actor, as the Yishan agent's do.
func RegisterMemory(server *mcp.Server, caller memorytool.Caller, projectID string) {
	sc := scope.Scope{ProjectID: projectID}
	for _, definition := range memorytool.Tools(memorytool.RPCBackend{Caller: caller}, sc) {
		server.AddTool(&mcp.Tool{
			Name:        definition.Name,
			Title:       definition.Label,
			Description: definition.Description,
			InputSchema: definition.Parameters,
		}, taskToolHandler(definition))
	}
}
