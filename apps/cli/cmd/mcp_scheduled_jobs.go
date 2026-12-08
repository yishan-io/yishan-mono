package cmd

import (
	"github.com/modelcontextprotocol/go-sdk/mcp"

	"yishan/apps/cli/internal/daemonclient"
	"yishan/apps/cli/internal/nativeagent/mcptools"
)

// scheduledJobProjectID is the default project of the scheduled job tools:
// the task project, otherwise the workspace, which then is a local folder
// whose jobs carry its id.
func scheduledJobProjectID(taskProjectID, workspaceID string) string {
	if taskProjectID != "" {
		return taskProjectID
	}
	return workspaceID
}

// registerScheduledJobs adds the scheduled job tools unless the session is a
// scheduled run.
func registerScheduledJobs(server *mcp.Server, client *daemonclient.PersistentClient, projectID, workspaceID string) {
	if !mcptools.OffersScheduledJobs() {
		return
	}
	mcptools.RegisterScheduledJobs(server, client, scheduledJobProjectID(projectID, workspaceID))
}
