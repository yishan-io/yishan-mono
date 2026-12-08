package service

import (
	"context"
	"errors"

	"yishan/apps/cli/internal/nativeagent"
	"yishan/apps/cli/internal/nativeagent/provider"
	"yishan/apps/cli/internal/nativeagent/session"
	"yishan/apps/cli/internal/rpc"
)

// NewAgentSessionError builds an agentSession.* error carrying reason in its
// data, so clients branch on the reason rather than the message.
func NewAgentSessionError(code int, reason AgentSessionErrorReason, message string) error {
	return &rpc.Error{Code: code, Message: message, Data: AgentSessionErrorData{Reason: reason}}
}

func sessionNotFound(sessionID string) error {
	return NewAgentSessionError(rpc.CodeNotFound, ReasonSessionNotFound, "agent session not found: "+sessionID)
}

func invalidParams(message string) error {
	return NewAgentSessionError(rpc.CodeInvalidParams, ReasonInvalidParams, message)
}

// toRPCError maps a host error to an agentSession error with its reason.
// Anything unrecognised is a HOST_FAILURE carrying the error text.
func toRPCError(err error) error {
	if err == nil {
		return nil
	}
	var invalid *session.InvalidOptionsError
	var modelNotFound *session.ModelNotFoundError
	var panicErr *session.PanicError
	var invalidEndpoint *provider.InvalidEndpointError
	switch {
	case errors.Is(err, nativeagent.ErrSessionExists):
		return NewAgentSessionError(rpc.CodeSessionExists, ReasonSessionExists, err.Error())
	case errors.Is(err, session.ErrSessionClosed), errors.Is(err, nativeagent.ErrClosed):
		return NewAgentSessionError(rpc.CodeSessionInactive, ReasonSessionStopping, err.Error())
	case errors.As(err, &invalid),
		errors.Is(err, session.ErrEmptyName),
		errors.Is(err, provider.ErrInvalidAPIKey),
		errors.As(err, &invalidEndpoint),
		errors.Is(err, session.ErrEntryNotFound):
		return invalidParams(err.Error())
	case errors.Is(err, provider.ErrEndpointNotFound):
		return NewAgentSessionError(rpc.CodeNotFound, ReasonProviderNotConfigured, err.Error())
	case errors.As(err, &modelNotFound):
		return NewAgentSessionError(rpc.CodeNotFound, ReasonModelNotFound, err.Error())
	case errors.Is(err, session.ErrNothingToCompact):
		return NewAgentSessionError(rpc.CodeServerError, ReasonNothingToCompact, err.Error())
	case errors.Is(err, session.ErrAbortTimeout):
		return NewAgentSessionError(rpc.CodeServerError, ReasonAbortTimeout, err.Error())
	case errors.As(err, &panicErr):
		return NewAgentSessionError(rpc.CodeServerError, ReasonHostFailure, err.Error())
	case errors.Is(err, context.Canceled), errors.Is(err, context.DeadlineExceeded):
		return NewAgentSessionError(rpc.CodeServerError, ReasonHostFailure, "request ended: "+err.Error())
	default:
		return NewAgentSessionError(rpc.CodeServerError, ReasonHostFailure, err.Error())
	}
}
