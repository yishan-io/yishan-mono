package app

import (
	"context"

	"yishan/apps/cli/internal/events"
	"yishan/apps/cli/internal/rpc"
)

// PingResult acknowledges that the daemon is reachable.
type PingResult struct {
	Status string `json:"status"`
}

// FrontendEventsStreamResult acknowledges a connection's event subscription.
type FrontendEventsStreamResult struct {
	Subscribed bool `json:"subscribed"`
}

func registerHostRPC(router *rpc.Router, hub *eventbus.Hub) {
	rpc.RegisterNoParams(router, rpc.MethodDaemonPing, func(context.Context) (PingResult, error) {
		return PingResult{Status: "ok"}, nil
	}, rpc.AllowRemote)
	rpc.RegisterConnNoParams(router, rpc.MethodFrontendEventsStream,
		func(_ context.Context, connection *rpc.Connection) (FrontendEventsStreamResult, error) {
			subscriptionID, events := hub.Subscribe()
			connection.AttachEventStream(events, rpc.MethodFrontendEventsStream, func() {
				hub.Unsubscribe(subscriptionID)
			})
			return FrontendEventsStreamResult{Subscribed: true}, nil
		}, rpc.AllowRemote)
}
