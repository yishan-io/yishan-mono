package workspace

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"sync"
	"testing"

	eventbus "yishan/apps/cli/internal/events"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/workspace"
	"yishan/apps/cli/internal/workspace/daemonrpc"
)

// frontendEvent is one event of the daemon's frontend event stream.
type frontendEvent struct {
	Topic   string          `json:"topic"`
	Payload json.RawMessage `json:"payload"`
}

// fakeDaemon answers the workspace methods. On workspace.create it pushes
// the events of events (in order, before it returns the id) to the
// connection's notification handler.
type fakeDaemon struct {
	mu      sync.Mutex
	params  map[string]any
	events  []frontendEvent
	handler func(string, json.RawMessage)
	closed  bool
	pingErr error
}

func newFakeDaemon(events ...frontendEvent) *fakeDaemon {
	return &fakeDaemon{params: map[string]any{}, events: events}
}

func (f *fakeDaemon) SetNotificationHandler(handler func(string, json.RawMessage)) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.handler = handler
}

func (f *fakeDaemon) Close() error { f.closed = true; return nil }

func (f *fakeDaemon) CallContext(_ context.Context, method string, params any, out any) error {
	f.mu.Lock()
	f.params[method] = params
	handler := f.handler
	f.mu.Unlock()
	var result any
	switch method {
	case rpc.MethodProjectListWithWkspaces:
		result = []map[string]any{
			{"id": "p1", "workspaces": []workspace.Record{{ID: "w1", ProjectID: "p1"}}},
			{"id": "p2", "workspaces": []workspace.Record{{ID: "w2", ProjectID: "p2"}}},
		}
	case rpc.MethodWorkspaceClose:
		result = rpc.WorkspaceCloseResult{Workspace: rpc.WorkspaceClosedRef{ID: "w1", Status: "closing"}}
	case rpc.MethodWorkspaceCreate:
		for _, event := range f.events {
			raw, _ := json.Marshal(event)
			handler(rpc.MethodFrontendEventsStream, raw)
		}
		result = map[string]any{"id": "w-new", "status": "creating"}
	case rpc.MethodDaemonPing:
		return f.pingErr
	default:
		return nil
	}
	raw, _ := json.Marshal(result)
	return json.Unmarshal(raw, out)
}

func event(topic string, payload any) frontendEvent {
	raw, _ := json.Marshal(payload)
	return frontendEvent{Topic: topic, Payload: raw}
}

func dialing(daemon *fakeDaemon) RPCBackend {
	return RPCBackend{Caller: daemon, Dial: func(context.Context) (EventConn, error) { return daemon, nil }}
}

func TestRPCBackendListsTheWorkspacesOfEveryProject(t *testing.T) {
	records, err := RPCBackend{Caller: newFakeDaemon()}.List(t.Context())
	if err != nil || len(records) != 2 || records[0].ID != "w1" || records[1].ID != "w2" {
		t.Fatalf("List = %+v, %v", records, err)
	}
}

func TestRPCBackendClosesWithoutForcingOrRemovingTheBranch(t *testing.T) {
	daemon := newFakeDaemon()
	closed, err := RPCBackend{Caller: daemon}.Close(t.Context(), "w1")
	if err != nil || closed != (Closed{ID: "w1", Status: "closing"}) {
		t.Fatalf("Close = %+v, %v", closed, err)
	}
	if got := daemon.params[rpc.MethodWorkspaceClose]; got != (workspace.CloseCommand{WorkspaceID: "w1"}) {
		t.Fatalf("params = %+v", got)
	}
}

func TestRPCBackendCreateWaitsForCompletionAndReportsProgress(t *testing.T) {
	daemon := newFakeDaemon(
		event(eventbus.TopicWorkspaceCreateProgress, workspace.CreateProgressEvent{WorkspaceID: "other", StepID: "x"}),
		event(eventbus.TopicWorkspaceCreateProgress, workspace.CreateProgressEvent{
			WorkspaceID: "w-new", StepID: "worktree", Status: "completed",
		}),
		event(eventbus.TopicWorkspaceCreateCompleted, map[string]any{
			"workspaceId": "w-new", "worktreePath": "/repo/fix", "taskRunStatus": "started",
			"taskRunSessionId": "s1", "taskRunTitle": "Fix",
		}),
	)
	var steps []string
	created, err := dialing(daemon).Create(t.Context(), CreateRequest{
		ProjectID: "p1", Branch: "fix", SourceBranch: "main", TaskRunPrompt: "Execute Task T-1",
		TaskRunAgent: "claude", Progress: func(e workspace.CreateProgressEvent) { steps = append(steps, e.StepID) },
	})
	if err != nil {
		t.Fatal(err)
	}
	want := Created{
		WorkspaceID: "w-new", LocalPath: "/repo/fix", TaskRunStatus: "started", TaskRunSessionID: "s1",
		TaskRunTitle: "Fix",
	}
	if created != want {
		t.Fatalf("created = %+v", created)
	}
	if strings.Join(steps, ",") != "worktree" {
		t.Fatalf("steps = %v", steps)
	}
	command := daemon.params[rpc.MethodWorkspaceCreate].(daemonrpc.CreateRequest)
	if command.Branch != "fix" || command.TaskRun == nil || command.TaskRun.AgentKind != "claude" ||
		command.TaskRun.Prompt != "Execute Task T-1" {
		t.Fatalf("command = %+v", command)
	}
	if daemon.handler != nil || !daemon.closed {
		t.Fatal("the create's connection was not released")
	}
}

func TestRPCBackendCreateReportsAFailedCreation(t *testing.T) {
	daemon := newFakeDaemon(event(eventbus.TopicWorkspaceCreateFailed,
		workspace.FailedEvent{WorkspaceID: "w-new", Message: "branch exists"}))
	_, err := dialing(daemon).Create(t.Context(), CreateRequest{ProjectID: "p1", Branch: "fix"})
	want := "workspace w-new creation failed: branch exists; inspect workspace and run state before retrying"
	if err == nil || err.Error() != want {
		t.Fatalf("err = %v", err)
	}
	if command := daemon.params[rpc.MethodWorkspaceCreate].(daemonrpc.CreateRequest); command.TaskRun != nil {
		t.Fatalf("task run without a prompt: %+v", command.TaskRun)
	}
}

// The daemon is pinged once a second, so this test takes about a second.
func TestRPCBackendCreateStopsWhenTheDaemonGoesAway(t *testing.T) {
	daemon := newFakeDaemon()
	daemon.pingErr = errors.New("connection closed")
	_, err := dialing(daemon).Create(t.Context(), CreateRequest{ProjectID: "p1", Branch: "fix"})
	if err == nil || !strings.Contains(err.Error(), "completion is unknown") {
		t.Fatalf("err = %v", err)
	}
}

func TestRPCBackendCreateNeedsADialer(t *testing.T) {
	if _, err := (RPCBackend{Caller: newFakeDaemon()}).Create(t.Context(), CreateRequest{}); err == nil {
		t.Fatal("created without a way to watch the creation")
	}
}

func TestRPCBackendCreateStopsWhenTheContextEnds(t *testing.T) {
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	_, err := dialing(newFakeDaemon()).Create(ctx, CreateRequest{ProjectID: "p1", Branch: "fix"})
	if !errors.Is(err, context.Canceled) || !strings.Contains(err.Error(), "workspace w-new was accepted") {
		t.Fatalf("err = %v", err)
	}
}
