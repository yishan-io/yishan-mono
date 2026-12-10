package daemonrpc

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"strings"
	"testing"
	"time"

	"yishan/apps/cli/internal/workspace"
)

func mustMarshalFrontendEvent(t *testing.T, topic string, payload any) json.RawMessage {
	t.Helper()
	encodedPayload, err := json.Marshal(payload)
	if err != nil {
		t.Fatalf("marshal payload: %v", err)
	}
	encodedEvent, err := json.Marshal(frontendEvent{Topic: topic, Payload: encodedPayload})
	if err != nil {
		t.Fatalf("marshal event: %v", err)
	}
	return encodedEvent
}

func TestCreateWatcher_ReplaysBufferedProgressAfterWorkspaceIDKnown(t *testing.T) {
	var progress []workspace.CreateProgressEvent
	watcher := newCreateWatcher(func(event workspace.CreateProgressEvent) { progress = append(progress, event) })

	for _, id := range []string{"ws-1", "ws-2"} {
		watcher.handleNotification("events.frontendStream",
			mustMarshalFrontendEvent(t, "workspace.create.progress", workspace.CreateProgressEvent{
				WorkspaceID: id, StepID: "worktree", Status: workspace.CreateProgressCompleted, Message: id,
			}))
	}
	watcher.setWorkspaceID("ws-1")
	watcher.handleNotification("events.frontendStream",
		mustMarshalFrontendEvent(t, "workspace.create.completed", CompletedEvent{
			WorkspaceID: "ws-1", WorktreePath: "/tmp/repo/.worktrees/feature-test",
		}))

	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	result, err := watcher.wait(ctx)
	if err != nil {
		t.Fatalf("wait: %v", err)
	}
	if result.Completed == nil || result.Completed.WorktreePath != "/tmp/repo/.worktrees/feature-test" {
		t.Fatalf("completed = %+v, want completion path", result.Completed)
	}
	if len(progress) != 1 || progress[0].Message != "ws-1" {
		t.Fatalf("progress = %+v, want only the buffered ws-1 event", progress)
	}
}

func TestCreateWatcher_ReportsFailure(t *testing.T) {
	watcher := newCreateWatcher(nil)
	watcher.setWorkspaceID("ws-1")
	watcher.handleNotification("events.frontendStream",
		mustMarshalFrontendEvent(t, "workspace.create.failed", FailedEvent{
			WorkspaceID: "ws-1", Message: "branch already exists",
		}))

	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	result, err := watcher.wait(ctx)
	if err != nil {
		t.Fatalf("wait: %v", err)
	}
	if result.Failed == nil || result.Failed.Message != "branch already exists" {
		t.Fatalf("failed = %+v, want failure event", result.Failed)
	}
}

type waitClient struct{ err error }

func (c waitClient) CallContext(context.Context, string, any, any) error { return c.err }

func TestCreateWatcher_AcceptedErrorsKeepID(t *testing.T) {
	for _, scenario := range []string{"cancel", "timeout", "connection"} {
		t.Run(scenario, func(t *testing.T) {
			ctx, cancel := context.WithCancel(context.Background())
			defer cancel()
			if scenario == "cancel" {
				cancel()
			}
			if scenario == "timeout" {
				var stop context.CancelFunc
				ctx, stop = context.WithDeadline(ctx, time.Now().Add(-time.Second))
				defer stop()
			}
			watcher := newCreateWatcher(nil)
			watcher.setWorkspaceID("ws-known")
			_, err := watcher.waitForCompletion(ctx, waitClient{err: io.EOF})
			if err == nil {
				t.Fatal("expected error")
			}
			for _, text := range []string{"ws-known", "accepted", "inspect", "before retrying"} {
				if !strings.Contains(err.Error(), text) {
					t.Errorf("error %q missing %q", err, text)
				}
			}
			if scenario == "connection" && !errors.Is(err, io.EOF) {
				t.Fatalf("lost cause: %v", err)
			}
		})
	}
}

// flowConn answers workspace.create and pushes one event before returning.
type flowConn struct {
	notification func(string, json.RawMessage)
	payload      json.RawMessage
	subscribeErr error
	createdID    string
}

func (c *flowConn) Call(method string, _ any, out any) error {
	switch method {
	case "events.frontendStream":
		return c.subscribeErr
	case "workspace.create":
		encoded := []byte(`{"id":"` + c.createdID + `","status":"creating"}`)
		if err := json.Unmarshal(encoded, out); err != nil {
			return err
		}
		if c.payload != nil {
			c.notification("events.frontendStream", c.payload)
		}
	}
	return nil
}
func (c *flowConn) CallContext(context.Context, string, any, any) error { return nil }
func (c *flowConn) SetNotificationHandler(handler func(string, json.RawMessage)) {
	c.notification = handler
}
func (c *flowConn) Close() error { return nil }

func TestCreate_ReturnsCompletion(t *testing.T) {
	conn := &flowConn{createdID: "ws-flow", payload: mustMarshalFrontendEvent(t, "workspace.create.completed",
		map[string]string{"workspaceId": "ws-flow", "taskRunStatus": "started"})}
	subscribed := false
	id, completed, err := Create(context.Background(), conn, CreateRequest{},
		CreateHooks{Subscribed: func() { subscribed = true }})
	if err != nil || id != "ws-flow" || completed == nil || completed.TaskRunStatus != "started" {
		t.Fatalf("Create = %q, %+v, %v", id, completed, err)
	}
	if !subscribed {
		t.Fatal("Subscribed hook not called")
	}
}

func TestCreate_ReportsFailureEvent(t *testing.T) {
	conn := &flowConn{createdID: "ws-flow", payload: mustMarshalFrontendEvent(t, "workspace.create.failed",
		FailedEvent{WorkspaceID: "ws-flow", Message: "boom"})}
	_, _, err := Create(context.Background(), conn, CreateRequest{}, CreateHooks{})
	want := "workspace ws-flow creation failed: boom; inspect workspace and run state before retrying"
	if err == nil || err.Error() != want {
		t.Fatalf("err = %v, want %q", err, want)
	}
}

func TestCreate_RejectsMissingID(t *testing.T) {
	_, _, err := Create(context.Background(), &flowConn{}, CreateRequest{}, CreateHooks{})
	if err == nil || err.Error() != "daemon did not return a workspace id" {
		t.Fatalf("err = %v", err)
	}
}

func TestCreate_SubscribeFailureSkipsHook(t *testing.T) {
	conn := &flowConn{subscribeErr: io.EOF}
	_, _, err := Create(context.Background(), conn, CreateRequest{}, CreateHooks{
		Subscribed: func() { t.Fatal("Subscribed must not run when subscribing fails") },
	})
	if !errors.Is(err, io.EOF) || !strings.HasPrefix(err.Error(), "subscribe to daemon event stream") {
		t.Fatalf("err = %v", err)
	}
}
