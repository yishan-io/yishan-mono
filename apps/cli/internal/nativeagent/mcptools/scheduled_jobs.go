package mcptools

import (
	"os"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	agentenv "yishan/apps/cli/internal/agent/env"
	"yishan/apps/cli/internal/nativeagent/ext/schedulejob"
)

// RegisterScheduledJobs adds the Yishan agent's scheduled job tools, whose
// projectId defaults to projectID (a project's id, or a local folder
// workspace's id), calling the daemon over caller.
func RegisterScheduledJobs(server *mcp.Server, caller schedulejob.Caller, projectID string) {
	for _, definition := range schedulejob.Tools(schedulejob.RPCBackend{Caller: caller}, projectID) {
		server.AddTool(&mcp.Tool{
			Name:        definition.Name,
			Title:       definition.Label,
			Description: definition.Description,
			InputSchema: definition.Parameters,
		}, taskToolHandler(definition))
	}
}

// OffersScheduledJobs is whether the session gets the scheduled job tools: a
// scheduled run's agent does not, so a job cannot schedule more jobs, as with
// the Yishan agent.
func OffersScheduledJobs() bool {
	return os.Getenv(agentenv.ScheduledJobEnvKey) == ""
}
