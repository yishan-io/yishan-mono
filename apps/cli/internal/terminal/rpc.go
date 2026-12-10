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
	rpc.RegisterConn(router, rpc.MethodTerminalStart, s.Start, rpc.AllowRemote)
	rpc.Register(router, rpc.MethodTerminalSend, func(
		_ context.Context, req SendRequest,
	) (SendResponse, error) {
		return s.deps.Terminals.Send(req)
	}, rpc.AllowRemote)
	rpc.Register(router, rpc.MethodTerminalStop, func(
		ctx context.Context, req StopRequest,
	) (StopResponse, error) {
		return s.deps.Terminals.Stop(ctx, req)
	}, rpc.AllowRemote)
	rpc.Register(router, rpc.MethodTerminalKillProcess, func(
		_ context.Context, req KillProcessRequest,
	) (KillProcessResponse, error) {
		return s.deps.Terminals.KillProcess(req)
	})
	rpc.Register(router, rpc.MethodTerminalListSessions, func(
		_ context.Context, req ListSessionsRequest,
	) ([]SessionSummary, error) {
		return s.deps.Terminals.ListSessions(req), nil
	}, rpc.AllowRemote)
	rpc.RegisterNoParams(router, rpc.MethodTerminalListPorts, func(ctx context.Context) ([]DetectedPort, error) {
		return s.deps.Terminals.ListDetectedPorts(ctx), nil
	})
	rpc.Register(router, rpc.MethodTerminalResize, func(
		_ context.Context, req ResizeRequest,
	) (ResizeResponse, error) {
		return s.deps.Terminals.Resize(req)
	}, rpc.AllowRemote)
	// A relay client may watch, type into and resize a running terminal; it
	// cannot start, stop or kill one.
	rpc.RegisterConn(router, rpc.MethodTerminalSubscribe, s.Subscribe, rpc.AllowRemote)
	rpc.RegisterConn(router, rpc.MethodTerminalUnsubscribe, s.Unsubscribe, rpc.AllowRemote)
}

// Start opens a terminal session. A client over the relay (the phone) gets the
// user's shell only: it types into it like any tab, but may not name the
// command, its arguments or its environment.
func (s *Service) Start(
	ctx context.Context, connection *rpc.Connection, req StartRequest,
) (StartResponse, error) {
	if connection.Remote() && (req.Command != "" || len(req.Args) > 0 || len(req.Env) > 0) {
		return StartResponse{}, rpc.NewError(rpc.CodeForbidden, "a remote client may only start the user's shell")
	}
	path, projectID, err := s.deps.Workspace(req.WorkspaceID)
	if err != nil {
		return StartResponse{}, err
	}
	if req.ProjectID == "" {
		req.ProjectID = projectID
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
		func() error { return streamTerminalEvents(connection, req.SessionID, subscription.Subscriber) },
		func(sessionID string, subscriptionID uint64) {
			_, _ = s.deps.Terminals.Unsubscribe(
				UnsubscribeRequest{SessionID: sessionID, SubscriptionID: subscriptionID},
			)
		},
	)
	return SubscribeResponse{History: subscription.History, Running: subscription.Running}, nil
}

func (s *Service) Unsubscribe(
	ctx context.Context,
	connection *rpc.Connection,
	req UnsubscribeRequest,
) (UnsubscribeResponse, error) {
	// Once this is answered nothing of the stream follows, so the subscriber can start a new one.
	connection.DetachSubscription(req.SessionID)
	return UnsubscribeResponse{Unsubscribed: true}, nil
}

func streamTerminalEvents(c *rpc.Connection, sessionID string, sub *subscriber) error {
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
		case event, ok := <-sub.events:
			if sub.isCancelled.Load() {
				return nil
			}
			if !ok {
				return endStream(c, batcher, sub)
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

// endStream sends what is left, and tells a subscriber that fell behind to start again.
func endStream(c *rpc.Connection, batcher *outputBatcher, sub *subscriber) error {
	if err := batcher.flush(c); err != nil {
		return err
	}
	if !sub.isLagging.Load() {
		return nil
	}
	return c.Notify("terminal.lagged", map[string]any{"sessionId": batcher.sessionID})
}

func handleTerminalEvent(c *rpc.Connection, event Event, batcher *outputBatcher) (bool, error) {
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

type outputBatcher struct {
	sessionID      string
	pendingPayload []byte
}

func newTerminalOutputBatcher(sessionID string) *outputBatcher {
	return &outputBatcher{
		sessionID:      sessionID,
		pendingPayload: make([]byte, 0, terminalOutputMaxBatchBytes),
	}
}

func (b *outputBatcher) append(conn *rpc.Connection, chunk []byte) error {
	b.pendingPayload = append(b.pendingPayload, chunk...)
	if len(b.pendingPayload) < terminalOutputMaxBatchBytes {
		return nil
	}
	return b.flush(conn)
}

func (b *outputBatcher) flush(conn *rpc.Connection) error {
	if len(b.pendingPayload) == 0 {
		return nil
	}

	frames := relayprotocol.EncodeBinaryFrame(relayprotocol.BinaryFrameOpcodeOutput, b.sessionID, b.pendingPayload)
	b.pendingPayload = b.pendingPayload[:0]
	return conn.WriteBinary(frames)
}

func (b *outputBatcher) hasPendingPayload() bool {
	return len(b.pendingPayload) > 0
}
