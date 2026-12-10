package daemonrpc

import (
	"context"
	"encoding/json"
	"fmt"
	"sync"
	"time"

	eventbus "yishan/apps/cli/internal/events"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
)

const (
	pingInterval = time.Second
	pingTimeout  = 5 * time.Second
)

// waitResult is how a watched create ended: exactly one of Completed and
// Failed is set.
type waitResult struct {
	Completed *CompletedEvent
	Failed    *FailedEvent
}

// createWatcher collects the create events the daemon pushes. Events can
// arrive before workspace.create returns the workspace's id, so they are
// kept until the id is known.
type createWatcher struct {
	mu          sync.Mutex
	workspaceID string
	backlog     []frontendEvent
	progress    func(workspace.CreateProgressEvent)
	resultCh    chan waitResult
}

// newCreateWatcher returns a watcher that passes progress events to
// progress, which may be nil.
func newCreateWatcher(progress func(workspace.CreateProgressEvent)) *createWatcher {
	return &createWatcher{progress: progress, resultCh: make(chan waitResult, 1)}
}

// setWorkspaceID names the workspace to watch and replays the events that
// arrived before it was known.
func (w *createWatcher) setWorkspaceID(workspaceID string) {
	w.mu.Lock()
	w.workspaceID = workspaceID
	backlog := append([]frontendEvent(nil), w.backlog...)
	w.backlog = nil
	w.mu.Unlock()

	for _, event := range backlog {
		w.processEvent(workspaceID, event)
	}
}

// handleNotification is the daemon connection's notification handler.
func (w *createWatcher) handleNotification(method string, params json.RawMessage) {
	if method != rpc.MethodFrontendEventsStream {
		return
	}
	var event frontendEvent
	if err := json.Unmarshal(params, &event); err != nil {
		return
	}

	w.mu.Lock()
	targetWorkspaceID := w.workspaceID
	if targetWorkspaceID == "" {
		w.backlog = append(w.backlog, event)
		w.mu.Unlock()
		return
	}
	w.mu.Unlock()

	w.processEvent(targetWorkspaceID, event)
}

// wait returns the first result, or ctx's error.
func (w *createWatcher) wait(ctx context.Context) (waitResult, error) {
	select {
	case <-ctx.Done():
		return waitResult{}, ctx.Err()
	case result := <-w.resultCh:
		return result, nil
	}
}

// pinger checks that the daemon is still there.
type pinger interface {
	CallContext(ctx context.Context, method string, params any, out any) error
}

// waitForCompletion waits for the result, pinging the daemon every second.
// When ctx ends or the daemon stops answering, the create was accepted but
// its outcome is unknown, and the error says so.
func (w *createWatcher) waitForCompletion(ctx context.Context, client pinger) (waitResult, error) {
	ticker := time.NewTicker(pingInterval)
	defer ticker.Stop()
	for {
		var err error
		select {
		case <-ctx.Done():
			err = ctx.Err()
		case result := <-w.resultCh:
			return result, nil
		case <-ticker.C:
			pingCtx, cancel := context.WithTimeout(ctx, pingTimeout)
			err = client.CallContext(pingCtx, rpc.MethodDaemonPing, nil, nil)
			cancel()
		}
		if err != nil {
			return waitResult{}, fmt.Errorf(
				"workspace %s was accepted; completion is unknown: %w; inspect workspace and run state before retrying",
				w.workspaceID,
				err,
			)
		}
	}
}

func (w *createWatcher) processEvent(workspaceID string, event frontendEvent) {
	switch event.Topic {
	case eventbus.TopicWorkspaceCreateProgress:
		var progress workspace.CreateProgressEvent
		if json.Unmarshal(event.Payload, &progress) == nil && progress.WorkspaceID == workspaceID &&
			w.progress != nil {
			w.progress(progress)
		}
	case eventbus.TopicWorkspaceCreateCompleted:
		var completed CompletedEvent
		if json.Unmarshal(event.Payload, &completed) == nil && completed.WorkspaceID == workspaceID {
			w.publishResult(waitResult{Completed: &completed})
		}
	case eventbus.TopicWorkspaceCreateFailed:
		var failed FailedEvent
		if json.Unmarshal(event.Payload, &failed) == nil && failed.WorkspaceID == workspaceID {
			w.publishResult(waitResult{Failed: &failed})
		}
	}
}

func (w *createWatcher) publishResult(result waitResult) {
	select {
	case w.resultCh <- result:
	default:
	}
}
