package cmd

import (
	"github.com/modelcontextprotocol/go-sdk/mcp"

	"yishan/apps/cli/internal/daemonclient"
	"yishan/apps/cli/internal/nativeagent/mcptools"
)

// registerScheduledJobs adds the scheduled job tools, whose projectId defaults
// to the session's project, unless the session is a scheduled run.
func registerScheduledJobs(server *mcp.Server, client *daemonclient.PersistentClient, projectID string) {
	if !mcptools.OffersScheduledJobs() {
		return
	}
	mcptools.RegisterScheduledJobs(server, client, projectID)
}
