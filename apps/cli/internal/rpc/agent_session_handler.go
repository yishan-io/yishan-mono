package rpc

import (
	"context"
	"encoding/json"
)

// AgentSessionService backs the agentSession.* methods of the Yishan agent.
// Start and Attach are connection-bound: the calling connection receives the
// session's events. Errors are agentSession errors (NewAgentSessionError) carrying a
// reason.
type AgentSessionService interface {
	Capabilities(ctx context.Context) (AgentSessionCapabilities, error)
	Start(ctx context.Context, connection *Connection, req AgentSessionStartParams) (SessionSnapshot, error)
	Attach(ctx context.Context, connection *Connection, req AgentSessionAttachParams) (AgentSessionAttachResult, error)
	Stop(ctx context.Context, req AgentSessionRef) (AgentSessionStopResult, error)
	Prompt(ctx context.Context, req AgentSessionPromptParams) (AgentSessionPromptResult, error)
	Abort(ctx context.Context, req AgentSessionRef) (AgentSessionEmptyResult, error)
	Compact(ctx context.Context, req AgentSessionCompactParams) (CompactionResult, error)
	GetMessages(ctx context.Context, req AgentSessionGetMessagesParams) (AgentSessionGetMessagesResult, error)
	GetState(ctx context.Context, req AgentSessionRef) (SessionSnapshot, error)
	SetModel(ctx context.Context, req AgentSessionSetModelParams) (AgentSessionSetModelResult, error)
	SetThinkingLevel(ctx context.Context, req AgentSessionSetThinkingLevelParams) (AgentSessionThinkingLevelResult, error)
	GetStats(ctx context.Context, req AgentSessionRef) (SessionStats, error)
	RespondUI(ctx context.Context, req AgentSessionRespondUIParams) (AgentSessionEmptyResult, error)
	Rename(ctx context.Context, req AgentSessionRenameParams) (AgentSessionEmptyResult, error)
	ListSessions(ctx context.Context, req AgentSessionListSessionsParams) (AgentSessionListSessionsResult, error)
	ListActive(ctx context.Context) (AgentSessionListActiveResult, error)
	ListModels(ctx context.Context) (AgentSessionListModelsResult, error)
	ListProviders(ctx context.Context) (AgentSessionListProvidersResult, error)
	SaveAPIKey(ctx context.Context, req AgentSessionSaveAPIKeyParams) (AgentSessionEmptyResult, error)
	RemoveProvider(ctx context.Context, req AgentSessionRemoveProviderParams) (AgentSessionEmptyResult, error)
	AgentLoginService
	AgentSkillService
}

// AgentSessionHandler decodes the agentSession.* namespace and calls exactly
// one service method per request. It holds no state.
type AgentSessionHandler struct {
	Services AgentSessionService
}

// Call implements Handler.
func (h *AgentSessionHandler) Call(ctx context.Context, connection *Connection, method string, params json.RawMessage) (any, error) {
	if result, handled, err := h.callSession(ctx, connection, method, params); handled {
		return result, err
	}
	if result, handled, err := h.callLogin(ctx, connection, method, params); handled {
		return result, err
	}
	return h.callDaemon(ctx, method, params)
}

// callSession handles the commands that act on one session.
func (h *AgentSessionHandler) callSession(ctx context.Context, connection *Connection, method string, params json.RawMessage) (any, bool, error) {
	s := h.Services
	var result any
	var err error
	switch method {
	case MethodAgentSessionStart:
		result, err = decodeThen(params, func(req AgentSessionStartParams) (SessionSnapshot, error) { return s.Start(ctx, connection, req) })
	case MethodAgentSessionAttach:
		result, err = decodeThen(params, func(req AgentSessionAttachParams) (AgentSessionAttachResult, error) {
			return s.Attach(ctx, connection, req)
		})
	case MethodAgentSessionGetMessages:
		result, err = decodeThen(params, func(req AgentSessionGetMessagesParams) (AgentSessionGetMessagesResult, error) {
			return s.GetMessages(ctx, req)
		})
	case MethodAgentSessionStop:
		result, err = decodeThen(params, func(req AgentSessionRef) (AgentSessionStopResult, error) { return s.Stop(ctx, req) })
	case MethodAgentSessionPrompt:
		result, err = decodeThen(params, func(req AgentSessionPromptParams) (AgentSessionPromptResult, error) { return s.Prompt(ctx, req) })
	case MethodAgentSessionAbort:
		result, err = decodeThen(params, func(req AgentSessionRef) (AgentSessionEmptyResult, error) { return s.Abort(ctx, req) })
	case MethodAgentSessionCompact:
		result, err = decodeThen(params, func(req AgentSessionCompactParams) (CompactionResult, error) { return s.Compact(ctx, req) })
	case MethodAgentSessionGetState:
		result, err = decodeThen(params, func(req AgentSessionRef) (SessionSnapshot, error) { return s.GetState(ctx, req) })
	case MethodAgentSessionSetModel:
		result, err = decodeThen(params, func(req AgentSessionSetModelParams) (AgentSessionSetModelResult, error) { return s.SetModel(ctx, req) })
	case MethodAgentSessionSetThinkingLevel:
		result, err = decodeThen(params, func(req AgentSessionSetThinkingLevelParams) (AgentSessionThinkingLevelResult, error) {
			return s.SetThinkingLevel(ctx, req)
		})
	case MethodAgentSessionGetStats:
		result, err = decodeThen(params, func(req AgentSessionRef) (SessionStats, error) { return s.GetStats(ctx, req) })
	case MethodAgentSessionRespondUI:
		result, err = decodeThen(params, func(req AgentSessionRespondUIParams) (AgentSessionEmptyResult, error) { return s.RespondUI(ctx, req) })
	case MethodAgentSessionRename:
		result, err = decodeThen(params, func(req AgentSessionRenameParams) (AgentSessionEmptyResult, error) { return s.Rename(ctx, req) })
	default:
		return nil, false, nil
	}
	return result, true, err
}

// callDaemon handles the daemon-level commands.
func (h *AgentSessionHandler) callDaemon(ctx context.Context, method string, params json.RawMessage) (any, error) {
	s := h.Services
	switch method {
	case MethodAgentSessionCapabilities:
		return s.Capabilities(ctx)
	case MethodAgentSessionListSessions:
		return decodeThen(params, func(req AgentSessionListSessionsParams) (AgentSessionListSessionsResult, error) {
			return s.ListSessions(ctx, req)
		})
	case MethodAgentSessionListActive:
		return s.ListActive(ctx)
	case MethodAgentSessionListSkills:
		return decodeThen(params, func(req AgentSessionListSkillsParams) (AgentSessionListSkillsResult, error) {
			return s.ListSkills(ctx, req)
		})
	case MethodAgentSessionListModels:
		return s.ListModels(ctx)
	case MethodAgentSessionListProviders:
		return s.ListProviders(ctx)
	case MethodAgentSessionSaveAPIKey:
		return decodeThen(params, func(req AgentSessionSaveAPIKeyParams) (AgentSessionEmptyResult, error) { return s.SaveAPIKey(ctx, req) })
	case MethodAgentSessionRemoveProvider:
		return decodeThen(params, func(req AgentSessionRemoveProviderParams) (AgentSessionEmptyResult, error) {
			return s.RemoveProvider(ctx, req)
		})
	default:
		return nil, NewRPCError(CodeMethodNotFound, "unknown agentSession method: "+method)
	}
}

// decodeThen decodes params into P and calls fn with it. Undecodable params
// are an INVALID_PARAMS agentSession error.
func decodeThen[P, R any](params json.RawMessage, fn func(P) (R, error)) (any, error) {
	var req P
	if err := DecodeParams(params, &req); err != nil {
		return nil, NewAgentSessionError(CodeInvalidParams, ReasonInvalidParams, err.Error())
	}
	return fn(req)
}
