package daemon

import (
	"context"

	"yishan/apps/cli/internal/events"
	"yishan/apps/cli/internal/rpc"
)

// DaemonPingResult acknowledges that the daemon is reachable.
type DaemonPingResult struct {
	Status string `json:"status"`
}

// FrontendEventsStreamResult acknowledges a connection's event subscription.
type FrontendEventsStreamResult struct {
	Subscribed bool `json:"subscribed"`
}

func registerHostRPC(router *rpc.Router, hub *eventbus.Hub) {
	rpc.RegisterNoParams(router, rpc.MethodDaemonPing, func(context.Context) (DaemonPingResult, error) {
		return DaemonPingResult{Status: "ok"}, nil
	})
	rpc.RegisterConnNoParams(router, rpc.MethodFrontendEventsStream,
		func(_ context.Context, connection *rpc.Connection) (FrontendEventsStreamResult, error) {
			subscriptionID, events := hub.Subscribe()
			connection.AttachEventStream(events, rpc.MethodFrontendEventsStream, func() {
				hub.Unsubscribe(subscriptionID)
			})
			return FrontendEventsStreamResult{Subscribed: true}, nil
		})
}
