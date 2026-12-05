package app

import (
	"context"
	"encoding/json"

	"yishan/apps/cli/internal/rpc"
)

// appHandler adapts the namespace router into the rpc server handler.
type appHandler struct {
	router *rpc.Router
}

// Call implements rpc.Handler.
func (h appHandler) Call(
	ctx context.Context,
	connection *rpc.Connection,
	method string,
	params json.RawMessage,
) (any, error) {
	return h.router.Call(ctx, connection, method, params)
}
