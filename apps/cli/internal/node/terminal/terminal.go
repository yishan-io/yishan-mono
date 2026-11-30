package terminal

import (
	"context"

	"yishan/apps/cli/internal/rpc"
	term "yishan/apps/cli/internal/terminal"
)

// Register binds the terminal RPC methods to their typed implementations.
func (s *Service) Register(router *rpc.Router) {
	rpc.RegisterConn(router, rpc.MethodTerminalStart, s.Start)
	rpc.Register(router, rpc.MethodTerminalSend, func(
		_ context.Context, req term.SendRequest,
	) (term.SendResponse, error) {
		return s.deps.Terminals.Send(req)
	})
	rpc.Register(router, rpc.MethodTerminalRead, func(
		_ context.Context, req term.ReadRequest,
	) (term.ReadResponse, error) {
		return s.deps.Terminals.Read(req)
	})
	rpc.Register(router, rpc.MethodTerminalStop, func(
		_ context.Context, req term.StopRequest,
	) (term.StopResponse, error) {
		return s.deps.Terminals.Stop(req)
	})
	rpc.Register(router, rpc.MethodTerminalKillProcess, func(
		_ context.Context, req term.KillProcessRequest,
	) (term.KillProcessResponse, error) {
		return s.deps.Terminals.KillProcess(req)
	})
	rpc.Register(router, rpc.MethodTerminalListSessions, func(
		_ context.Context, req term.ListSessionsRequest,
	) ([]term.SessionSummary, error) {
		return s.deps.Terminals.ListSessions(req), nil
	})
	rpc.RegisterNoParams(router, rpc.MethodTerminalListPorts, func(context.Context) ([]term.DetectedPort, error) {
		return s.deps.Terminals.ListDetectedPorts(), nil
	})
	rpc.Register(router, rpc.MethodTerminalResize, func(
		_ context.Context, req term.ResizeRequest,
	) (term.ResizeResponse, error) {
		return s.deps.Terminals.Resize(req)
	})
	rpc.RegisterConn(router, rpc.MethodTerminalSubscribe, s.Subscribe)
	rpc.RegisterConn(router, rpc.MethodTerminalUnsubscribe, s.Unsubscribe)
}

func (s *Service) Start(
	ctx context.Context, connection *rpc.Connection, req term.StartRequest,
) (term.StartResponse, error) {
	handle, err := s.deps.Workspace.HandleFor(req.WorkspaceID)
	if err != nil {
		return term.StartResponse{}, err
	}
	return handle.TerminalStart(ctx, req)
}

func (s *Service) Subscribe(
	ctx context.Context, connection *rpc.Connection, req term.SubscribeRequest,
) (term.SubscribeResponse, error) {
	subscription, err := s.deps.Terminals.Subscribe(req)
	if err != nil {
		return term.SubscribeResponse{}, err
	}
	connection.AttachSubscription(
		req.SessionID,
		subscription.ID,
		subscription.Events,
		func(sessionID string, subscriptionID uint64) {
			_, _ = s.deps.Terminals.Unsubscribe(
				term.UnsubscribeRequest{SessionID: sessionID, SubscriptionID: subscriptionID},
			)
		},
	)
	return term.SubscribeResponse{Subscribed: true}, nil
}

func (s *Service) Unsubscribe(
	ctx context.Context,
	connection *rpc.Connection,
	req term.UnsubscribeRequest,
) (term.UnsubscribeResponse, error) {
	connection.DetachSubscription(req.SessionID)
	return term.UnsubscribeResponse{Unsubscribed: true}, nil
}
