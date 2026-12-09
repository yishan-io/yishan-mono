package pushnotify

import (
	"context"
	"sync/atomic"
	"testing"
	"time"

	"yishan/apps/cli/internal/agent/hook"
	agentkind "yishan/apps/cli/internal/agent/kind"
	eventbus "yishan/apps/cli/internal/events"
)

type harness struct {
	hub     *eventbus.Hub
	sent    chan Notification
	idle    atomic.Int64 // time.Duration
	enabled atomic.Bool
	now     atomic.Int64 // unix nanoseconds
}

func startHarness(t *testing.T) *harness {
	t.Helper()
	h := &harness{hub: eventbus.NewHub(), sent: make(chan Notification, 8)}
	h.idle.Store(int64(time.Hour))
	h.enabled.Store(true)
	notifier := New(Deps{
		Events:  h.hub,
		NodeID:  "node-1",
		Enabled: h.enabled.Load,
		Idle:    func(context.Context) (time.Duration, bool) { return time.Duration(h.idle.Load()), true },
		Names: func(_ context.Context, workspaceID string) (string, string, bool) {
			return "mobile-polish", "yishan-mono", workspaceID != "gone"
		},
		TerminalSession: func(tabID string) (string, bool) { return "term-" + tabID, true },
		Send: func(_ context.Context, notification Notification) error {
			h.sent <- notification
			return nil
		},
		Now: func() time.Time { return time.Unix(0, h.now.Load()) },
	})
	ctx, cancel := context.WithCancel(context.Background())
	t.Cleanup(cancel)
	notifier.Start(ctx)
	return h
}

func (h *harness) publish(agent, workspaceID, tabID, eventType string, failed bool) {
	payload := hook.StatusNotification(hook.RunStatus{
		Agent: agent, WorkspaceID: workspaceID, SessionKey: workspaceID + ":" + tabID + ":pane-" + tabID,
		EventType: eventType, Failed: failed,
	})
	h.hub.Publish(eventbus.Event{Topic: eventbus.TopicNotificationEvent, Payload: payload})
}

func (h *harness) expectSent(t *testing.T) Notification {
	t.Helper()
	select {
	case notification := <-h.sent:
		return notification
	case <-time.After(2 * time.Second):
		t.Fatal("no push notification was sent")
		return Notification{}
	}
}

func (h *harness) expectNone(t *testing.T) {
	t.Helper()
	select {
	case notification := <-h.sent:
		t.Fatalf("unexpected push notification %+v", notification)
	case <-time.After(50 * time.Millisecond):
	}
}

func TestNotifierSendsWaitFinishAndFailWithTheSessionToOpen(t *testing.T) {
	h := startHarness(t)
	h.publish(agentkind.Yishan, "ws-1", "chat-1", "wait_input", false)
	got := h.expectSent(t)
	want := Notification{
		Event: EventWaitInput, AgentKind: "ys", WorkspaceName: "mobile-polish", ProjectName: "yishan-mono",
		NodeID: "node-1", WorkspaceID: "ws-1", SessionID: "chat-1",
	}
	if got != want {
		t.Fatalf("got %+v, want %+v", got, want)
	}
	h.publish(agentkind.Claude, "ws-1", "tab-9", "stop", true)
	if got := h.expectSent(t); got.Event != EventFailed || got.SessionID != "term-tab-9" {
		t.Fatalf("claude failure: got %+v", got)
	}
	h.publish(agentkind.Yishan, "ws-1", "chat-2", "stop", false)
	if got := h.expectSent(t); got.Event != EventFinished {
		t.Fatalf("finish: got %+v", got)
	}
}

func TestNotifierLeavesOutStartsOtherAgentsAndGoneWorkspaces(t *testing.T) {
	h := startHarness(t)
	h.publish(agentkind.Yishan, "ws-1", "chat-1", "start", false)
	h.publish(agentkind.Codex, "ws-1", "tab-1", "wait_input", false)
	h.publish(agentkind.Yishan, "gone", "chat-1", "wait_input", false)
	h.expectNone(t)
}

func TestNotifierDropsRepeatsWithinTheWindow(t *testing.T) {
	h := startHarness(t)
	h.publish(agentkind.Yishan, "ws-1", "chat-1", "wait_input", false)
	h.expectSent(t)
	h.publish(agentkind.Yishan, "ws-1", "chat-1", "wait_input", false)
	h.expectNone(t)
	h.now.Add(int64(dedupeWindow))
	h.publish(agentkind.Yishan, "ws-1", "chat-1", "wait_input", false)
	h.expectSent(t)
}

func TestNotifierStaysQuietWhileDisabledOrAtTheDesk(t *testing.T) {
	h := startHarness(t)
	h.enabled.Store(false)
	h.publish(agentkind.Yishan, "ws-1", "chat-1", "wait_input", false)
	h.expectNone(t)

	h.enabled.Store(true)
	h.idle.Store(int64(30 * time.Second))
	h.publish(agentkind.Yishan, "ws-1", "chat-2", "wait_input", false)
	h.expectNone(t)
}
