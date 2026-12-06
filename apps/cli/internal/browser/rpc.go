package browser

import (
	"context"
	"encoding/json"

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
}
