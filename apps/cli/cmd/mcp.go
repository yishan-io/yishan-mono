package cmd

import (
	"context"
	"encoding/json"
	"fmt"

	"yishan/apps/cli/internal/daemonclient"
	"yishan/apps/cli/internal/nativeagent/mcptools"

	"github.com/modelcontextprotocol/go-sdk/mcp"
	"github.com/rs/zerolog"
	"github.com/rs/zerolog/log"
	"github.com/spf13/cobra"

	"yishan/apps/cli/cmd/output"
)

var mcpCmd = &cobra.Command{
	Use:   "mcp",
	Short: "Start MCP server for AI agents",
	Long: `Start a Model Context Protocol (MCP) server that AI coding agents
can connect to via stdio. The MCP server exposes yishan workspace
management, the Local Task tools, the memory tools, the browser tools (for
the workspace's browser tabs in the desktop app) and the scheduled job tools
as MCP tools. Tasks belong to YISHAN_PROJECT_ID, else to the project of the
workspace that holds the working directory, else they are global; memory
covers the same project and the user's own scope. Scheduled jobs default to
the same project, else to the local folder workspace; a scheduled run's own
agent does not get the scheduled job tools.

Requires a running daemon. Start one with:
  yishan daemon start

The MCP server reads JSON-RPC messages from stdin and writes to stdout.
All logs and diagnostics go to stderr.`,
	Example: `  yishan mcp`,
	Args:    cobra.NoArgs,
	RunE:    runMCPServer,
}

func runMCPServer(_ *cobra.Command, _ []string) error {
	log.Logger = zerolog.Nop()

	wsURL, err := findDaemonForStreaming()
	if err != nil {
		return err
	}

	daemonClient, err := daemonclient.NewPersistent(context.Background(), wsURL)
	if err != nil {
		return fmt.Errorf("connect to daemon at %s: %w", wsURL, err)
	}
	defer daemonClient.Close()

	server := mcp.NewServer(
		&mcp.Implementation{Name: "yishan", Version: "0.1.0"},
		&mcp.ServerOptions{Instructions: mcptools.Instructions(mcptools.OffersScheduledJobs())},
	)
	projectID := currentTaskProjectID(daemonClient)
	mcptools.RegisterTasks(server, daemonClient, projectID)
	mcptools.RegisterMemory(server, daemonClient, projectID)
	workspaceID := currentBrowserWorkspaceID(daemonClient)
	mcptools.RegisterBrowser(server, daemonClient, workspaceID)
	mcptools.RegisterPullRequests(server, daemonClient, workspaceID)
	registerScheduledJobs(server, daemonClient, projectID, workspaceID)
	mcptools.RegisterWorkspaces(server, daemonClient, wsURL, projectID, workspaceID)

	mcp.AddTool(
		server,
		&mcp.Tool{
			Name: "project_list",
			Description: "List all projects. Returns project id, name, repo URL, repo " +
				"key, and related metadata for each project.",
		},
		func(_ context.Context, _ *mcp.CallToolRequest, _ any) (*mcp.CallToolResult, any, error) {
			var projects []map[string]any
			if err := daemonClient.Call("project.list", nil, &projects); err != nil {
				return textErrorResult(fmt.Sprintf("failed to list projects: %v", err)), nil, nil
			}

			if len(projects) == 0 {
				return textResult("No projects found."), nil, nil
			}

			encoded, err := json.MarshalIndent(projects, "", "  ")
			if err != nil {
				return textErrorResult(fmt.Sprintf("failed to encode projects: %v", err)), nil, nil
			}
			return textResult(string(encoded)), nil, nil
		},
	)

	return server.Run(context.Background(), &mcp.StdioTransport{})
}

func textResult(text string) *mcp.CallToolResult {
	return &mcp.CallToolResult{
		Content: []mcp.Content{&mcp.TextContent{Text: text}},
	}
}

func textErrorResult(text string) *mcp.CallToolResult {
	return &mcp.CallToolResult{
		Content: []mcp.Content{&mcp.TextContent{Text: text}},
		IsError: true,
	}
}

func init() {
	rootCmd.AddCommand(mcpCmd)
	mcpCmd.AddCommand(mcpConfigCmd)
}

// mcpConfigCmd prints the MCP server config users add to their agent configs
// to connect to the yishan MCP server. The daemon does not write these files;
// users opt in by merging the shown entries into their existing config.
var mcpConfigCmd = &cobra.Command{
	Use:   "config",
	Short: "Print MCP server config to add to agent configs",
	Long: `Print the yishan MCP server entry to add to each agent's config.
The daemon does not modify agent configs; add the shown entry to your
existing config file to opt in.`,
	Args: cobra.NoArgs,
	RunE: func(_ *cobra.Command, _ []string) error {
		return output.PrintAny(map[string]any{
			"instructions": "Add the yishan entry to your existing config (do not replace the whole file).",
			"configs": map[string]any{
				"opencode": map[string]any{
					"path": "$XDG_CONFIG_HOME/opencode/opencode.json",
					"add": map[string]any{
						"mcp": map[string]any{
							"yishan": map[string]any{
								"type":    "local",
								"command": []string{"yishan", "mcp"},
							},
						},
					},
				},
				"claudeDesktop": map[string]any{
					"path": "~/.claude/claude_desktop_config.json",
					"add": map[string]any{
						"mcpServers": map[string]any{
							"yishan": map[string]any{
								"command": "yishan",
								"args":    []string{"mcp"},
							},
						},
					},
				},
				"claudeCode": map[string]any{
					"path": "~/.claude.json",
					"add": map[string]any{
						"mcpServers": map[string]any{
							"yishan": map[string]any{
								"command": "yishan",
								"args":    []string{"mcp"},
							},
						},
					},
				},
			},
		})
	},
}
