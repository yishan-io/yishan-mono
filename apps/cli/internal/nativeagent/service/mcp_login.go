package service

import (
	"context"
	"errors"

	"github.com/MichaelKinsy/PiG/mcp/oauth"

	"yishan/apps/cli/internal/nativeagent/ext/mcpservers"
	"yishan/apps/cli/internal/nativeagent/provider"
	"yishan/apps/cli/internal/rpc"
)

// McpLogin starts the OAuth sign-in to an MCP server for the calling
// connection and returns at once; like a provider's, it reports through
// agent.login.event, with the server named in mcpServer.
func (s *Service) McpLogin(
	_ context.Context,
	connection *rpc.Connection,
	req AgentSessionMcpServerParams,
) (AgentSessionLoginResult, error) {
	if connection == nil {
		return AgentSessionLoginResult{}, invalidParams("a sign-in needs a connection")
	}
	return s.startMcpLogin(connection, req)
}

func (s *Service) startMcpLogin(
	connection loginConnection,
	req AgentSessionMcpServerParams,
) (AgentSessionLoginResult, error) {
	server, err := mcpServerName(req.Server)
	if err != nil {
		return AgentSessionLoginResult{}, err
	}
	agent := s.deps.Agent
	if err := agent.CheckSignInMCP(req.CWD, server); err != nil {
		return AgentSessionLoginResult{}, mcpServerError(err)
	}
	return s.beginLogin(connection, loginTarget{
		mcpServer: server,
		run: func(ctx context.Context, ui provider.LoginUI) error {
			return agent.SignInMCP(ctx, req.CWD, server, mcpSignInPrompt{ui: ui})
		},
	})
}

// McpLogout removes an MCP server's stored sign-in.
func (s *Service) McpLogout(_ context.Context, req AgentSessionMcpServerParams) (AgentSessionMcpLogoutResult, error) {
	server, err := mcpServerName(req.Server)
	if err != nil {
		return AgentSessionMcpLogoutResult{}, err
	}
	removed, err := s.deps.Agent.SignOutMCP(req.CWD, server)
	if err != nil {
		return AgentSessionMcpLogoutResult{}, mcpServerError(err)
	}
	return AgentSessionMcpLogoutResult{SignedOut: removed}, nil
}

// mcpServerError is the RPC error of a change to a server or its sign-in.
func mcpServerError(err error) error {
	switch {
	case errors.Is(err, mcpservers.ErrUnknownServer):
		return NewAgentSessionError(rpc.CodeNotFound, ReasonMcpServerNotFound, err.Error())
	case errors.Is(err, mcpservers.ErrNoOAuth):
		return NewAgentSessionError(rpc.CodeInvalidParams, ReasonMcpNoOAuth, err.Error())
	case errors.Is(err, mcpservers.ErrNotApproved):
		return NewAgentSessionError(rpc.CodeInvalidParams, ReasonMcpNotApproved, err.Error())
	case errors.Is(err, mcpservers.ErrNotUserServer):
		return NewAgentSessionError(rpc.CodeInvalidParams, ReasonMcpNotUserServer, err.Error())
	case isInvalidConfig(err):
		return NewAgentSessionError(rpc.CodeInvalidParams, ReasonMcpInvalidConfig, err.Error())
	}
	return toRPCError(err)
}

// mcpSignInPrompt shows an MCP sign-in through a sign-in's UI: the
// authorization URL as an auth_url notice, and the fallback for a browser
// that cannot reach the loopback callback as a manual_code prompt.
type mcpSignInPrompt struct{ ui provider.LoginUI }

func (p mcpSignInPrompt) ShowAuthorizationURL(u oauth.URL) {
	p.ui.Notify(provider.LoginNotice{Kind: provider.NoticeAuthURL, URL: u.Href()})
}

func (p mcpSignInPrompt) PromptForRedirectURL(ctx context.Context) (string, error) {
	return p.ui.Prompt(ctx, provider.LoginPrompt{
		Kind:        provider.PromptManualCode,
		Message:     "If the browser cannot finish the sign-in, paste the address it ended on.",
		Placeholder: "http://localhost:…",
	})
}
