package service

import (
	"context"

	"yishan/apps/cli/internal/rpc"
)

// The agentSession.* methods: the Yishan agent's session protocol.
const (
	MethodAgentSessionCapabilities      = "agentSession.capabilities"
	MethodAgentSessionStart             = "agentSession.start"
	MethodAgentSessionAttach            = "agentSession.attach"
	MethodAgentSessionStop              = "agentSession.stop"
	MethodAgentSessionPrompt            = "agentSession.prompt"
	MethodAgentSessionAbort             = "agentSession.abort"
	MethodAgentSessionCompact           = "agentSession.compact"
	MethodAgentSessionGetMessages       = "agentSession.getMessages"
	MethodAgentSessionGetState          = "agentSession.getState"
	MethodAgentSessionSetModel          = "agentSession.setModel"
	MethodAgentSessionSetThinkingLevel  = "agentSession.setThinkingLevel"
	MethodAgentSessionSetPermissionMode = "agentSession.setPermissionMode"
	MethodAgentSessionGetStats          = "agentSession.getStats"
	MethodAgentSessionRespondUI         = "agentSession.respondUi"
	MethodAgentSessionRename            = "agentSession.rename"
	MethodAgentSessionListSessions      = "agentSession.listSessions"
	MethodAgentSessionListActive        = "agentSession.listActive"
	MethodAgentSessionListModels        = "agentSession.listModels"
	MethodAgentSessionListProviders     = "agentSession.listProviders"
	MethodAgentSessionSaveAPIKey        = "agentSession.saveApiKey"
	MethodAgentSessionRemoveProvider    = "agentSession.removeProvider"
	MethodAgentSessionListEndpoints     = "agentSession.listEndpoints"
	MethodAgentSessionSaveEndpoint      = "agentSession.saveEndpoint"
	MethodAgentSessionRemoveEndpoint    = "agentSession.removeEndpoint"
	MethodAgentSessionDiscoverModels    = "agentSession.discoverEndpointModels"
	MethodAgentSessionStartSubagent     = "agentSession.startSubagent"
	MethodAgentSessionStopSubagent      = "agentSession.stopSubagent"
	// MethodAgentSessionStopBackgroundCommand stops a Claude Code background shell command.
	MethodAgentSessionStopBackgroundCommand = "agentSession.stopBackgroundCommand"
	MethodAgentSessionListRoles             = "agentSession.listRoles"
	MethodAgentSessionOpenSubagent          = "agentSession.openSubagent"
	MethodAgentSessionOpenScheduled         = "agentSession.openScheduled"
	MethodAgentSessionContinueSubagent      = "agentSession.continueSubagent"
	MethodAgentSessionListTools             = "agentSession.listTools"
	MethodAgentSessionRoleDetail            = "agentSession.roleDetail"
	MethodAgentSessionSaveRole              = "agentSession.saveRole"
	MethodAgentSessionRemoveRole            = "agentSession.removeRole"
)

// Register binds the agentSession.* methods. Start, Attach and Login are
// connection-bound: the calling connection receives their events. A nil
// service (the agent is off) still registers every method, so the method
// table stays the same; each call then fails with HOST_FAILURE, as it does
// in a service from Unavailable.
func (s *Service) Register(router *rpc.Router) {
	s.registerSession(router)
	s.registerDaemon(router)
	rpc.RegisterConn(router, MethodAgentSessionLogin, withConn(s, (*Service).Login))
	rpc.RegisterConn(router, MethodAgentSessionMcpLogin, withConn(s, (*Service).McpLogin))
	rpc.Register(router, MethodAgentSessionMcpLogout, with(s, (*Service).McpLogout))
	rpc.Register(router, MethodAgentSessionMcpListServers, with(s, (*Service).McpListServers))
	rpc.Register(router, MethodAgentSessionMcpProbeServer, with(s, (*Service).McpProbeServer))
	rpc.Register(router, MethodAgentSessionMcpSaveServer, with(s, (*Service).McpSaveServer))
	rpc.Register(router, MethodAgentSessionMcpRemoveServer, with(s, (*Service).McpRemoveServer))
	rpc.Register(router, MethodAgentSessionMcpSetServerEnabled, with(s, (*Service).McpSetServerEnabled))
	rpc.Register(router, MethodAgentSessionMcpApproveServer, with(s, (*Service).McpApproveServer))
	rpc.Register(router, MethodAgentSessionMcpRevokeServer, with(s, (*Service).McpRevokeServer))
	rpc.Register(router, MethodAgentSessionRespondLogin, with(s, (*Service).RespondLogin))
	rpc.Register(router, MethodAgentSessionCancelLogin, with(s, (*Service).CancelLogin))
}

// registerSession binds the commands that act on one session.
func (s *Service) registerSession(router *rpc.Router) {
	rpc.RegisterConn(router, MethodAgentSessionStart, withConn(s, (*Service).Start), rpc.AllowRemote)
	rpc.RegisterConn(router, MethodAgentSessionAttach, withConn(s, (*Service).Attach), rpc.AllowRemote)
	rpc.Register(router, MethodAgentSessionStop, with(s, (*Service).Stop), rpc.AllowRemote)
	rpc.Register(router, MethodAgentSessionPrompt, with(s, (*Service).Prompt), rpc.AllowRemote)
	rpc.Register(router, MethodAgentSessionAbort, with(s, (*Service).Abort), rpc.AllowRemote)
	rpc.Register(router, MethodAgentSessionCompact, with(s, (*Service).Compact))
	rpc.Register(router, MethodAgentSessionGetMessages, with(s, (*Service).GetMessages), rpc.AllowRemote)
	rpc.Register(router, MethodAgentSessionGetState, with(s, (*Service).GetState), rpc.AllowRemote)
	rpc.Register(router, MethodAgentSessionSetModel, with(s, (*Service).SetModel), rpc.AllowRemote)
	rpc.Register(router, MethodAgentSessionSetThinkingLevel, with(s, (*Service).SetThinkingLevel), rpc.AllowRemote)
	rpc.Register(router, MethodAgentSessionSetPermissionMode, with(s, (*Service).SetPermissionMode), rpc.AllowRemote)
	rpc.Register(router, MethodAgentSessionGetStats, with(s, (*Service).GetStats))
	rpc.Register(router, MethodAgentSessionRespondUI, with(s, (*Service).RespondUI), rpc.AllowRemote)
	rpc.Register(router, MethodAgentSessionRename, with(s, (*Service).Rename))
	rpc.Register(router, MethodAgentSessionStartSubagent, with(s, (*Service).StartSubagent))
	rpc.Register(router, MethodAgentSessionContinueSubagent, with(s, (*Service).ContinueSubagent))
	rpc.RegisterNoParams(router, MethodAgentSessionListTools, withoutParams(s, (*Service).ListTools))
	rpc.Register(router, MethodAgentSessionRoleDetail, with(s, (*Service).RoleDetail))
	rpc.Register(router, MethodAgentSessionSaveRole, with(s, (*Service).SaveRole))
	rpc.Register(router, MethodAgentSessionRemoveRole, with(s, (*Service).RemoveRole))
	rpc.Register(router, MethodAgentSessionStopSubagent, with(s, (*Service).StopSubagent))
	rpc.Register(router, MethodAgentSessionStopBackgroundCommand, with(s, (*Service).StopBackgroundCommand))
	rpc.RegisterConn(router, MethodAgentSessionOpenSubagent, withConn(s, (*Service).OpenSubagent))
	rpc.RegisterConn(router, MethodAgentSessionOpenScheduled, withConn(s, (*Service).OpenScheduled))
}

// registerDaemon binds the daemon-level commands.
func (s *Service) registerDaemon(router *rpc.Router) {
	rpc.RegisterNoParams(router, MethodAgentSessionCapabilities, withoutParams(s, (*Service).Capabilities))
	rpc.Register(router, MethodAgentSessionListSessions, with(s, (*Service).ListSessions), rpc.AllowRemote)
	rpc.RegisterNoParams(router, MethodAgentSessionListActive, withoutParams(s, (*Service).ListActive), rpc.AllowRemote)
	rpc.Register(router, MethodAgentSessionListSkills, with(s, (*Service).ListSkills), rpc.AllowRemote)
	rpc.RegisterNoParams(router, MethodAgentSessionListModels, withoutParams(s, (*Service).ListModels), rpc.AllowRemote)
	rpc.RegisterNoParams(router, MethodAgentSessionListProviders, withoutParams(s, (*Service).ListProviders))
	rpc.Register(router, MethodAgentSessionSaveAPIKey, with(s, (*Service).SaveAPIKey))
	rpc.Register(router, MethodAgentSessionRemoveProvider, with(s, (*Service).RemoveProvider))
	rpc.RegisterNoParams(router, MethodAgentSessionListEndpoints, withoutParams(s, (*Service).ListEndpoints))
	rpc.Register(router, MethodAgentSessionSaveEndpoint, with(s, (*Service).SaveEndpoint))
	rpc.Register(router, MethodAgentSessionRemoveEndpoint, with(s, (*Service).RemoveEndpoint))
	rpc.Register(router, MethodAgentSessionDiscoverModels, with(s, (*Service).DiscoverEndpointModels))
	rpc.RegisterNoParams(router, MethodAgentSessionListRoles, withoutParams(s, (*Service).ListRoles))
}

// unavailable is the error of every call while the agent is off: a nil
// service, or one from Unavailable, which also says why.
func (s *Service) unavailable() error {
	message := "the Yishan agent is unavailable"
	switch {
	case s == nil:
	case s.off != nil:
		message += ": " + s.off.Error()
	default:
		return nil
	}
	return NewAgentSessionError(rpc.CodeServerError, ReasonHostFailure, message)
}

func with[Req, Res any](
	s *Service, fn func(*Service, context.Context, Req) (Res, error),
) func(context.Context, Req) (Res, error) {
	return func(ctx context.Context, req Req) (Res, error) {
		if err := s.unavailable(); err != nil {
			var zero Res
			return zero, err
		}
		return fn(s, ctx, req)
	}
}

func withConn[Req, Res any](
	s *Service, fn func(*Service, context.Context, *rpc.Connection, Req) (Res, error),
) func(context.Context, *rpc.Connection, Req) (Res, error) {
	return func(ctx context.Context, connection *rpc.Connection, req Req) (Res, error) {
		if err := s.unavailable(); err != nil {
			var zero Res
			return zero, err
		}
		return fn(s, ctx, connection, req)
	}
}

func withoutParams[Res any](
	s *Service,
	fn func(*Service, context.Context) (Res, error),
) func(context.Context) (Res, error) {
	return func(ctx context.Context) (Res, error) {
		if err := s.unavailable(); err != nil {
			var zero Res
			return zero, err
		}
		return fn(s, ctx)
	}
}
