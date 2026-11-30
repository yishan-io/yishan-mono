// Package rpc owns the daemon's JSON-RPC transport: protocol types, WebSocket
// connection state, request concurrency limits, event subscriptions, binary
// terminal frames, and namespace routing. It does not import workspace,
// memory, usage, or agent implementations — the daemon composes the transport
// around its service graph.
package rpc

import (
	"encoding/json"
	"errors"

	relayprotocol "yishan/packages/relay-protocol-go"

	"yishan/apps/cli/internal/apperror"
)

// Wire envelope types live in the shared relay protocol module so the daemon
// and the relay server encode one JSON-RPC shape. rpc keeps the exported
// names its consumers use.

// Request is a JSON-RPC 2.0 request envelope.
type Request = relayprotocol.Request

// Response is a JSON-RPC 2.0 response envelope.
type response = relayprotocol.Response

// Notification is a server-initiated JSON-RPC 2.0 notification (no id).
type Notification = relayprotocol.Notification

// RPCError is a JSON-RPC 2.0 error object.
type RPCError = relayprotocol.RPCError

// DecodeParams unmarshals raw params into out, mapping empty/invalid input to
// an invalid-params RPC error.
func DecodeParams(raw json.RawMessage, out any) error {
	if len(raw) == 0 {
		return NewRPCError(CodeInvalidParams, "missing params")
	}
	if err := json.Unmarshal(raw, out); err != nil {
		return NewRPCError(CodeInvalidParams, "invalid params")
	}
	return nil
}

// asJSONID decodes a raw JSON id into a JSON-encodable value.
func asJSONID(raw json.RawMessage) any {
	if len(raw) == 0 {
		return nil
	}
	var id any
	if err := json.Unmarshal(raw, &id); err != nil {
		return nil
	}
	return id
}

// MapRPCError converts a handler error into an RPC error object. Structured
// rpc.Error values pass through; domain errors map to wire codes; anything
// else becomes a generic server error.
func MapRPCError(err error) *RPCError {
	var e *Error
	if errors.As(err, &e) {
		return &RPCError{Code: e.Code, Message: e.Message}
	}
	var appErr *apperror.Error
	if errors.As(err, &appErr) {
		return &RPCError{Code: mapAppErrorCode(appErr.Code), Message: appErr.DisplayMessage(err)}
	}
	return &RPCError{Code: CodeServerError, Message: err.Error()}
}

func mapAppErrorCode(code apperror.Code) int {
	switch code {
	case apperror.InvalidParams:
		return CodeInvalidParams
	case apperror.NotFound:
		return CodeNotFound
	case apperror.PathRestricted:
		return CodePathRestricted
	case apperror.ToolUnavailable:
		return CodeToolUnavailable
	case apperror.SessionInactive:
		return CodeSessionInactive
	default:
		return CodeServerError
	}
}
