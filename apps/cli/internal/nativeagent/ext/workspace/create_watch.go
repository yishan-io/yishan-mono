package workspace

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

// CreateTimeout bounds how long workspace_create waits for a workspace, whose
// setup script may run long.
const CreateTimeout = 10 * time.Minute

// pingInterval is how often a create's wait checks that the daemon is still
// there.
var pingInterval = 2 * time.Second

type frontendEvent struct {
	Topic   string          `json:"topic"`
	Payload json.RawMessage `json:"payload"`
}

type createdEvent struct {
	WorkspaceID      string `json:"workspaceId"`
	WorktreePath     string `json:"worktreePath"`
	TaskRunStatus    string `json:"taskRunStatus"`
	TaskRunSessionID string `json:"taskRunSessionId"`
	TaskRunTitle     string `json:"taskRunTitle"`
}

type createOutcome struct {
	created Created
	err     error
}

// createWatch collects the create events the daemon pushes. Events can
// arrive before workspace.create returns the workspace's id, so they are kept
// until the id is known.
type createWatch struct {
	progress func(workspace.CreateProgressEvent)
	mu       sync.Mutex
	id       string
	backlog  []frontendEvent
	done     chan createOutcome
}

func newCreateWatch(progress func(workspace.CreateProgressEvent)) *createWatch {
	return &createWatch{progress: progress, done: make(chan createOutcome, 1)}
}

func (w *createWatch) handle(method string, params json.RawMessage) {
	if method != rpc.MethodFrontendEventsStream {
		return
	}
	var event frontendEvent
	if json.Unmarshal(params, &event) != nil {
		return
	}
	w.mu.Lock()
	id := w.id
	if id == "" {
		w.backlog = append(w.backlog, event)
	}
	w.mu.Unlock()
	if id != "" {
		w.process(id, event)
	}
}

// wait waits until workspace id finished creating, the daemon went away or
// ctx ended.
func (w *createWatch) wait(ctx context.Context, conn Caller, id string) (Created, error) {
	w.mu.Lock()
	backlog := w.backlog
	w.id, w.backlog = id, nil
	w.mu.Unlock()
	for _, event := range backlog {
		w.process(id, event)
	}
	ticker := time.NewTicker(pingInterval)
	defer ticker.Stop()
	for {
		select {
		case outcome := <-w.done:
			return outcome.created, outcome.err
		case <-ctx.Done():
			return Created{}, unknownCompletion(id, ctx.Err())
		case <-ticker.C:
			if err := conn.CallContext(ctx, rpc.MethodDaemonPing, nil, nil); err != nil {
				return Created{}, unknownCompletion(id, err)
			}
		}
	}
}

func unknownCompletion(id string, err error) error {
	return fmt.Errorf("workspace %s did not finish creating: %w; inspect workspace and run state before "+
		"retrying", id, err)
}

func (w *createWatch) process(id string, event frontendEvent) {
	switch event.Topic {
	case eventbus.TopicWorkspaceCreateProgress:
		var progress workspace.CreateProgressEvent
		if json.Unmarshal(event.Payload, &progress) == nil && progress.WorkspaceID == id && w.progress != nil {
			w.progress(progress)
		}
	case eventbus.TopicWorkspaceCreateCompleted:
		var created createdEvent
		if json.Unmarshal(event.Payload, &created) == nil && created.WorkspaceID == id {
			w.finish(createOutcome{created: Created{
				WorkspaceID: id, LocalPath: created.WorktreePath, TaskRunStatus: created.TaskRunStatus,
				TaskRunSessionID: created.TaskRunSessionID, TaskRunTitle: created.TaskRunTitle,
			}})
		}
	case eventbus.TopicWorkspaceCreateFailed:
		var failed workspace.FailedEvent
		if json.Unmarshal(event.Payload, &failed) == nil && failed.WorkspaceID == id {
			w.finish(createOutcome{err: fmt.Errorf("workspace %s creation failed: %s; inspect workspace and "+
				"run state before retrying", id, failed.Message)})
		}
	}
}

func (w *createWatch) finish(outcome createOutcome) {
	select {
	case w.done <- outcome:
	default:
	}
}
