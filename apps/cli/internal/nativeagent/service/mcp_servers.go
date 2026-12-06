package service

import (
	"context"
	"errors"
	"strings"

	"yishan/apps/cli/internal/nativeagent/ext/mcpservers"
	"yishan/apps/cli/internal/nativeagent/mcpclient"
)

// McpListServers lists the MCP servers of a session in a folder.
func (s *Service) McpListServers(
	_ context.Context, req AgentSessionMcpListServersParams,
) (AgentSessionMcpListServersResult, error) {
	servers, errs := mcpservers.ListServers(s.deps.Agent.MCP(), req.CWD)
	out := AgentSessionMcpListServersResult{Servers: make([]McpServerInfo, 0, len(servers)), Errors: []string{}}
	for _, server := range servers {
		out.Servers = append(out.Servers, toWireMcpServer(server))
	}
	for _, err := range errs {
		out.Errors = append(out.Errors, err.Error())
	}
	return out, nil
}

func toWireMcpServer(server mcpservers.ServerInfo) McpServerInfo {
	config := server.Config
	info := McpServerInfo{
		Name: server.Name, Scope: string(server.Scope), File: server.File, Config: server.Raw,
		Enabled: config.Enabled == nil || *config.Enabled, Description: config.Description,
		Approved: server.Approved, UsesOAuth: server.UsesOAuth, SignedIn: server.SignedIn,
		ToolPrefix: mcpservers.Namespace(server.Name) + "__",
	}
	if server.Err != nil {
		info.Error = server.Err.Error()
		return info
	}
	info.Transport = "stdio"
	if config.IsHTTP() {
		info.Transport = "http"
	}
	return info
}

// McpProbeServer connects a server once and lists its tools.
func (s *Service) McpProbeServer(
	ctx context.Context, req AgentSessionMcpServerParams,
) (AgentSessionMcpProbeServerResult, error) {
	server, err := mcpServerName(req.Server)
	if err != nil {
		return AgentSessionMcpProbeServerResult{}, err
	}
	probe, err := mcpservers.ProbeServer(ctx, s.deps.Agent.MCP(), req.CWD, server)
	if err != nil {
		return AgentSessionMcpProbeServerResult{}, mcpServerError(err)
	}
	out := AgentSessionMcpProbeServerResult{
		State: probe.State, Error: probe.Error, Instructions: probe.Instructions, Tools: []McpServerTool{},
	}
	for _, tool := range probe.Tools {
		out.Tools = append(
			out.Tools,
			McpServerTool{Name: tool.Name, ToolName: tool.ToolName, Description: tool.Description},
		)
	}
	return out, nil
}

// McpSaveServer adds a server to the user's mcp.json or replaces its entry.
func (s *Service) McpSaveServer(
	_ context.Context,
	req AgentSessionMcpSaveServerParams,
) (AgentSessionEmptyResult, error) {
	server, err := mcpServerName(req.Server)
	if err != nil {
		return AgentSessionEmptyResult{}, err
	}
	if err := mcpservers.SaveServer(s.deps.Agent.MCP(), server, req.Config); err != nil {
		return AgentSessionEmptyResult{}, mcpServerError(err)
	}
	return AgentSessionEmptyResult{}, nil
}

// McpRemoveServer removes a server from the user's mcp.json.
func (s *Service) McpRemoveServer(
	_ context.Context, req AgentSessionMcpServerParams,
) (AgentSessionMcpRemoveServerResult, error) {
	server, err := mcpServerName(req.Server)
	if err != nil {
		return AgentSessionMcpRemoveServerResult{}, err
	}
	removed, err := mcpservers.RemoveServer(s.deps.Agent.MCP(), server)
	if err != nil {
		return AgentSessionMcpRemoveServerResult{}, mcpServerError(err)
	}
	return AgentSessionMcpRemoveServerResult{Removed: removed}, nil
}

// McpSetServerEnabled turns a server of the user's mcp.json on or off.
func (s *Service) McpSetServerEnabled(
	_ context.Context, req AgentSessionMcpSetServerEnabledParams,
) (AgentSessionEmptyResult, error) {
	server, err := mcpServerName(req.Server)
	if err != nil {
		return AgentSessionEmptyResult{}, err
	}
	if err := mcpservers.SetServerEnabled(s.deps.Agent.MCP(), server, req.Enabled); err != nil {
		return AgentSessionEmptyResult{}, mcpServerError(err)
	}
	return AgentSessionEmptyResult{}, nil
}

// McpApproveServer lets sessions in the folder connect a project's server as
// it is configured now.
func (s *Service) McpApproveServer(
	_ context.Context,
	req AgentSessionMcpServerParams,
) (AgentSessionEmptyResult, error) {
	return s.changeApproval(req, mcpservers.ApproveServer)
}

// McpRevokeServer stops sessions in the folder from connecting a project's
// server.
func (s *Service) McpRevokeServer(_ context.Context, req AgentSessionMcpServerParams) (AgentSessionEmptyResult, error) {
	return s.changeApproval(req, mcpservers.RevokeServer)
}

func (s *Service) changeApproval(
	req AgentSessionMcpServerParams, change func(mcpservers.Deps, string, string) error,
) (AgentSessionEmptyResult, error) {
	server, err := mcpServerName(req.Server)
	if err != nil {
		return AgentSessionEmptyResult{}, err
	}
	if strings.TrimSpace(req.CWD) == "" {
		return AgentSessionEmptyResult{}, invalidParams("cwd is required")
	}
	if err := change(s.deps.Agent.MCP(), req.CWD, server); err != nil {
		return AgentSessionEmptyResult{}, mcpServerError(err)
	}
	return AgentSessionEmptyResult{}, nil
}

func mcpServerName(server string) (string, error) {
	server = strings.TrimSpace(server)
	if server == "" {
		return "", invalidParams("server is required")
	}
	return server, nil
}

// isInvalidConfig reports a server entry that is not a valid configuration.
func isInvalidConfig(err error) bool {
	var invalid *mcpclient.InvalidError
	return errors.As(err, &invalid)
}
