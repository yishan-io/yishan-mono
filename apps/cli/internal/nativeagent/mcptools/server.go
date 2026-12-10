package mcptools

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"yishan/apps/cli/internal/daemonclient"
	"yishan/apps/cli/internal/rpc"
)

// NewServer builds the yishan MCP server for the session that ResolveSession
// places, with every tool reaching the daemon through client.
func NewServer(ctx context.Context, client *daemonclient.PersistentClient, daemonURL string) *mcp.Server {
	server := mcp.NewServer(
		&mcp.Implementation{Name: "yishan", Version: "0.1.0"},
		&mcp.ServerOptions{Instructions: Instructions(OffersScheduledJobs())},
	)
	session := ResolveSession(ctx, client)
	RegisterTasks(server, client, session.ProjectID)
	RegisterMemory(server, client, session.ProjectID)
	RegisterBrowser(server, client, session.WorkspaceID)
	RegisterPullRequests(server, client, session.WorkspaceID)
	if OffersScheduledJobs() {
		RegisterScheduledJobs(server, client, session.ProjectID)
	}
	RegisterWorkspaces(server, client, daemonURL, session.ProjectID, session.WorkspaceID)
	registerProjects(server, client)
	return server
}

// projectCaller makes one daemon call without a context.
type projectCaller interface {
	Call(method string, params any, out any) error
}

// registerProjects adds project_list.
func registerProjects(server *mcp.Server, client projectCaller) {
	mcp.AddTool(
		server,
		&mcp.Tool{
			Name: "project_list",
			Description: "List all projects. Returns project id, name, repo URL, repo " +
				"key, and related metadata for each project.",
		},
		func(_ context.Context, _ *mcp.CallToolRequest, _ any) (*mcp.CallToolResult, any, error) {
			return listProjects(client), nil, nil
		},
	)
}

func listProjects(client projectCaller) *mcp.CallToolResult {
	var projects []map[string]any
	if err := client.Call(rpc.MethodProjectList, nil, &projects); err != nil {
		return textErrorResult(fmt.Sprintf("failed to list projects: %v", err))
	}
	if len(projects) == 0 {
		return textResult("No projects found.")
	}
	encoded, err := json.MarshalIndent(projects, "", "  ")
	if err != nil {
		return textErrorResult(fmt.Sprintf("failed to encode projects: %v", err))
	}
	return textResult(string(encoded))
}
