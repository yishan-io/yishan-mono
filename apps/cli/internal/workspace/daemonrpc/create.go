// Package daemonrpc holds the CLI side of the daemon's workspace methods:
// creating a workspace and waiting for its events, and listing this
// machine's workspaces.
package daemonrpc

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
)

// CreateRequest is the workspace.create request.
type CreateRequest struct {
	ProjectID     string                   `json:"projectId"`
	Branch        string                   `json:"branch,omitempty"`
	SourceBranch  string                   `json:"sourceBranch,omitempty"`
	WorkspaceName string                   `json:"workspaceName,omitempty"`
	TaskRun       *workspace.TaskRunConfig `json:"taskRun,omitempty"`
}

// CompletedEvent is the workspace.create.completed payload.
type CompletedEvent struct {
	WorkspaceID             string `json:"workspaceId"`
	WorktreePath            string `json:"worktreePath"`
	LifecycleScriptWarnings []any  `json:"lifecycleScriptWarnings,omitempty"`
	TaskRunStatus           string `json:"taskRunStatus,omitempty"`
	TaskRunSessionID        string `json:"taskRunSessionId,omitempty"`
	TaskRunTitle            string `json:"taskRunTitle,omitempty"`
	// TaskRunAgent runs the session: "ys" or "claude" (a Claude Code chat).
	TaskRunAgent string `json:"taskRunAgent,omitempty"`
}

// FailedEvent is the workspace.create.failed payload.
type FailedEvent struct {
	WorkspaceID string `json:"workspaceId"`
	Message     string `json:"message"`
}

// CreateHooks lets the caller report a create as it happens. Both are
// optional.
type CreateHooks struct {
	// Subscribed runs once the event stream is open, before the create call.
	Subscribed func()
	// Progress receives the progress events of the new workspace.
	Progress func(workspace.CreateProgressEvent)
}

// EventConn is the daemon connection Create needs: calls, and the events the
// daemon pushes. *daemonclient.PersistentClient is one.
type EventConn interface {
	CallContext(ctx context.Context, method string, params any, out any) error
	SetNotificationHandler(handler func(method string, params json.RawMessage))
}

type createAccepted struct {
	ID     string `json:"id"`
	Status string `json:"status"`
}

// Create asks the daemon to create a workspace and waits until it reports
// the workspace completed or failed. It returns the new workspace's id with
// its completion event.
func Create(
	ctx context.Context,
	conn EventConn,
	request CreateRequest,
	hooks CreateHooks,
) (string, *CompletedEvent, error) {
	watcher := newCreateWatcher(hooks.Progress)
	conn.SetNotificationHandler(watcher.handleNotification)
	defer conn.SetNotificationHandler(nil)

	if err := conn.CallContext(ctx, rpc.MethodFrontendEventsStream, nil, nil); err != nil {
		return "", nil, fmt.Errorf("subscribe to daemon event stream: %w", err)
	}
	if hooks.Subscribed != nil {
		hooks.Subscribed()
	}
	var accepted createAccepted
	if err := conn.CallContext(ctx, rpc.MethodWorkspaceCreate, request, &accepted); err != nil {
		return "", nil, err
	}
	if accepted.ID == "" {
		return "", nil, errors.New("daemon did not return a workspace id")
	}
	watcher.setWorkspaceID(accepted.ID)
	completed, err := watcher.awaitOutcome(ctx, conn)
	return accepted.ID, completed, err
}

// awaitOutcome turns the watcher's result into the completion event or the
// error the caller reports.
func (w *createWatcher) awaitOutcome(ctx context.Context, conn EventConn) (*CompletedEvent, error) {
	result, err := w.waitForCompletion(ctx, conn)
	if err != nil {
		return nil, err
	}
	if result.Failed != nil {
		return nil, fmt.Errorf(
			"workspace %s creation failed: %s; inspect workspace and run state before retrying",
			w.workspaceID,
			result.Failed.Message,
		)
	}
	if result.Completed == nil {
		return nil, fmt.Errorf(
			"workspace %s was accepted but finished without a completion event; inspect workspace and run state "+
				"before retrying",
			w.workspaceID,
		)
	}
	return result.Completed, nil
}

// frontendEvent is one event of the daemon's frontend event stream.
type frontendEvent struct {
	Topic   string          `json:"topic"`
	Payload json.RawMessage `json:"payload"`
}
