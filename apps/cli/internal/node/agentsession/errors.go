package agentsession

import (
	"context"
	"errors"

	"yishan/apps/cli/internal/nativeagent/host"
	"yishan/apps/cli/internal/nativeagent/provider"
	"yishan/apps/cli/internal/rpc"
)

func sessionNotFound(sessionID string) error {
	return rpc.NewAgentSessionError(rpc.CodeNotFound, rpc.ReasonSessionNotFound, "agent session not found: "+sessionID)
}

func invalidParams(message string) error {
	return rpc.NewAgentSessionError(rpc.CodeInvalidParams, rpc.ReasonInvalidParams, message)
}

// toRPCError maps a host error to an agentSession error with its reason.
// Anything unrecognised is a HOST_FAILURE carrying the error text.
func toRPCError(err error) error {
	if err == nil {
		return nil
	}
	var invalid *host.InvalidOptionsError
	var modelNotFound *host.ModelNotFoundError
	var panicErr *host.PanicError
	switch {
	case errors.Is(err, host.ErrSessionExists):
		return rpc.NewAgentSessionError(rpc.CodeSessionExists, rpc.ReasonSessionExists, err.Error())
	case errors.Is(err, host.ErrSessionClosed), errors.Is(err, host.ErrHostClosed):
		return rpc.NewAgentSessionError(rpc.CodeSessionInactive, rpc.ReasonSessionStopping, err.Error())
	case errors.As(err, &invalid), errors.Is(err, host.ErrEmptyName), errors.Is(err, provider.ErrInvalidAPIKey), errors.Is(err, host.ErrEntryNotFound):
		return invalidParams(err.Error())
	case errors.As(err, &modelNotFound):
		return rpc.NewAgentSessionError(rpc.CodeNotFound, rpc.ReasonModelNotFound, err.Error())
	case errors.Is(err, host.ErrNothingToCompact):
		return rpc.NewAgentSessionError(rpc.CodeServerError, rpc.ReasonNothingToCompact, err.Error())
	case errors.Is(err, host.ErrAbortTimeout):
		return rpc.NewAgentSessionError(rpc.CodeServerError, rpc.ReasonAbortTimeout, err.Error())
	case errors.As(err, &panicErr):
		return rpc.NewAgentSessionError(rpc.CodeServerError, rpc.ReasonHostFailure, err.Error())
	case errors.Is(err, context.Canceled), errors.Is(err, context.DeadlineExceeded):
		return rpc.NewAgentSessionError(rpc.CodeServerError, rpc.ReasonHostFailure, "request ended: "+err.Error())
	default:
		return rpc.NewAgentSessionError(rpc.CodeServerError, rpc.ReasonHostFailure, err.Error())
	}
}
