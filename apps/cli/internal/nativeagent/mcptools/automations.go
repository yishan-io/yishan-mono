package mcptools

import (
	"os"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	agentenv "yishan/apps/cli/internal/agent/env"
	"yishan/apps/cli/internal/nativeagent/ext/automationtool"
)

// RegisterAutomations adds the Yishan agent's automation tools, whose
// projectId defaults to projectID, calling the daemon over caller.
func RegisterAutomations(server *mcp.Server, caller automationtool.Caller, projectID string) {
	for _, definition := range automationtool.Tools(automationtool.RPCBackend{Caller: caller}, projectID) {
		server.AddTool(&mcp.Tool{
			Name:        definition.Name,
			Title:       definition.Label,
			Description: definition.Description,
			InputSchema: definition.Parameters,
		}, toolHandler(definition))
	}
}

// OffersAutomations is whether the session gets the automation tools: the
// agent of an automation's run does not, so an automation cannot create more
// automations, as with the Yishan agent.
func OffersAutomations() bool {
	return os.Getenv(agentenv.AutomationRunEnvKey) == ""
}
