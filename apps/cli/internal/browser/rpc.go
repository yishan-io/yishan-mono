package browser

import (
	"context"
	"encoding/json"

	"yishan/apps/cli/internal/apperror"
	"yishan/apps/cli/internal/rpc"
)

// AttachHostResult acknowledges that the connection is the browser host.
type AttachHostResult struct {
	Attached bool `json:"attached"`
}

// RespondParams answers one request: its result, or the error that stopped it.
type RespondParams struct {
	RequestID string          `json:"requestId"`
	Result    json.RawMessage `json:"result,omitempty"`
	// Error is shown to the agent as is.
	Error string `json:"error,omitempty"`
}

// CallParams is one browser request from a client: Call over RPC.
type CallParams struct {
	WorkspaceID string `json:"workspaceId"`
	// TabID names the tab; empty means the workspace's most recently shown one.
	TabID string          `json:"tabId,omitempty"`
	Op    Op              `json:"op"`
	Args  json.RawMessage `json:"args,omitempty"`
}

// call runs a client's request; its result is the op's result as the host sent it.
func (s *Service) call(ctx context.Context, params CallParams) (json.RawMessage, error) {
	if params.WorkspaceID == "" || params.Op == "" {
		return nil, apperror.New(apperror.InvalidParams, "workspaceId and op are required")
	}
	args := params.Args
	if len(args) == 0 {
		args = json.RawMessage("{}")
	}
	return s.Call(ctx, Call{WorkspaceID: params.WorkspaceID, TabID: params.TabID, Op: params.Op, Args: args})
}

// Register binds the browser host methods to their wire names.
func (s *Service) Register(router *rpc.Router) {
	rpc.RegisterConnNoParams(router, MethodAttachHost,
		func(_ context.Context, connection *rpc.Connection) (AttachHostResult, error) {
			s.attachHost(connection)
			return AttachHostResult{Attached: true}, nil
		})
	rpc.RegisterConn(router, MethodRespond,
		func(_ context.Context, connection *rpc.Connection, params RespondParams) (struct{}, error) {
			return struct{}{}, s.respond(connection, params)
		})
	rpc.Register(router, MethodCall, s.call)
}
