package terminal

import (
	"context"
	"time"

	relayprotocol "yishan/packages/relay-protocol-go"

	"yishan/apps/cli/internal/rpc"
)

const (
	terminalOutputFlushInterval = 16 * time.Millisecond
	terminalOutputMaxBatchBytes = 32 * 1024
)

// Register binds the terminal RPC methods to their typed implementations.
func (s *Service) Register(router *rpc.Router) {
	rpc.RegisterConn(router, rpc.MethodTerminalStart, s.Start)
	rpc.Register(router, rpc.MethodTerminalSend, func(
		_ context.Context, req SendRequest,
	) (SendResponse, error) {
		return s.deps.Terminals.Send(req)
	})
	rpc.Register(router, rpc.MethodTerminalRead, func(
		_ context.Context, req ReadRequest,
	) (ReadResponse, error) {
		return s.deps.Terminals.Read(req)
	})
	rpc.Register(router, rpc.MethodTerminalStop, func(
		_ context.Context, req StopRequest,
	) (StopResponse, error) {
		return s.deps.Terminals.Stop(req)
	})
	rpc.Register(router, rpc.MethodTerminalKillProcess, func(
		_ context.Context, req KillProcessRequest,
	) (KillProcessResponse, error) {
		return s.deps.Terminals.KillProcess(req)
	})
	rpc.Register(router, rpc.MethodTerminalListSessions, func(
		_ context.Context, req ListSessionsRequest,
	) ([]SessionSummary, error) {
		return s.deps.Terminals.ListSessions(req), nil
	})
	rpc.RegisterNoParams(router, rpc.MethodTerminalListPorts, func(context.Context) ([]DetectedPort, error) {
		return s.deps.Terminals.ListDetectedPorts(), nil
	})
	rpc.Register(router, rpc.MethodTerminalResize, func(
		_ context.Context, req ResizeRequest,
	) (ResizeResponse, error) {
		return s.deps.Terminals.Resize(req)
	})
	rpc.RegisterConn(router, rpc.MethodTerminalSubscribe, s.Subscribe)
	rpc.RegisterConn(router, rpc.MethodTerminalUnsubscribe, s.Unsubscribe)
}

func (s *Service) Start(
	ctx context.Context, connection *rpc.Connection, req StartRequest,
) (StartResponse, error) {
	path, projectID, orgID, err := s.deps.Workspace(req.WorkspaceID)
	if err != nil {
		return StartResponse{}, err
	}
	if req.ProjectID == "" {
		req.ProjectID = projectID
	}
	if req.OrgID == "" {
		req.OrgID = orgID
	}
	return s.deps.Terminals.Start(ctx, path, req)
}

func (s *Service) Subscribe(
	ctx context.Context, connection *rpc.Connection, req SubscribeRequest,
) (SubscribeResponse, error) {
	subscription, err := s.deps.Terminals.Subscribe(req)
	if err != nil {
		return SubscribeResponse{}, err
	}
	connection.AttachSubscription(
		req.SessionID,
		subscription.ID,
		func() error { return streamTerminalEvents(connection, req.SessionID, subscription.Events) },
		func(sessionID string, subscriptionID uint64) {
			_, _ = s.deps.Terminals.Unsubscribe(
				UnsubscribeRequest{SessionID: sessionID, SubscriptionID: subscriptionID},
			)
		},
	)
	return SubscribeResponse{Subscribed: true}, nil
}

func (s *Service) Unsubscribe(
	ctx context.Context,
	connection *rpc.Connection,
	req UnsubscribeRequest,
) (UnsubscribeResponse, error) {
	connection.DetachSubscription(req.SessionID)
	return UnsubscribeResponse{Unsubscribed: true}, nil
}

func streamTerminalEvents(c *rpc.Connection, sessionID string, events <-chan Event) error {
	batcher := newTerminalOutputBatcher(sessionID)
	flushTimer := time.NewTimer(terminalOutputFlushInterval)
	if !flushTimer.Stop() {
		select {
		case <-flushTimer.C:
		default:
		}
	}
	defer flushTimer.Stop()

	var flushTimerC <-chan time.Time

	for {
		select {
		case <-flushTimerC:
			flushTimerC = nil
			if err := batcher.flush(c); err != nil {
				return err
			}
		case event, ok := <-events:
			if !ok {
				return batcher.flush(c)
			}
			shouldArmFlush, err := handleTerminalEvent(c, event, batcher)
			if err != nil {
				return err
			}
			if !shouldArmFlush {
				continue
			}
			if flushTimerC != nil {
				continue
			}
			flushTimer.Reset(terminalOutputFlushInterval)
			flushTimerC = flushTimer.C
		}
	}
}

func handleTerminalEvent(c *rpc.Connection, event Event, batcher *terminalOutputBatcher) (bool, error) {
	switch event.Type {
	case "output":
		if len(event.RawChunk) == 0 {
			return false, nil
		}
		if err := batcher.append(c, event.RawChunk); err != nil {
			return false, err
		}
		return batcher.hasPendingPayload(), nil
	case "exit":
		if err := batcher.flush(c); err != nil {
			return false, err
		}
		return false, c.Notify("terminal.exit", map[string]any{
			"sessionId": event.SessionID,
			"exitCode":  event.ExitCode,
		})
	default:
		return false, nil
	}
}

type terminalOutputBatcher struct {
	sessionID      string
	pendingPayload []byte
}

func newTerminalOutputBatcher(sessionID string) *terminalOutputBatcher {
	return &terminalOutputBatcher{
		sessionID:      sessionID,
		pendingPayload: make([]byte, 0, terminalOutputMaxBatchBytes),
	}
}

func (b *terminalOutputBatcher) append(conn *rpc.Connection, chunk []byte) error {
	b.pendingPayload = append(b.pendingPayload, chunk...)
	if len(b.pendingPayload) < terminalOutputMaxBatchBytes {
		return nil
	}
	return b.flush(conn)
}

func (b *terminalOutputBatcher) flush(conn *rpc.Connection) error {
	if len(b.pendingPayload) == 0 {
		return nil
	}

	frames := relayprotocol.EncodeBinaryFrame(relayprotocol.BinaryFrameOpcodeOutput, b.sessionID, b.pendingPayload)
	b.pendingPayload = b.pendingPayload[:0]
	return conn.WriteBinary(frames)
}

func (b *terminalOutputBatcher) hasPendingPayload() bool {
	return len(b.pendingPayload) > 0
}
