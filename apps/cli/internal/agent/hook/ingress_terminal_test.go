package hook

import (
	"net/http"
	"testing"
	"time"
	"yishan/apps/cli/internal/terminal"

	"yishan/apps/cli/internal/events"
)

func TestServeAgentHookPublishesTerminalAgentChangedOnStart(t *testing.T) {
	hub := eventbus.NewHub()
	ingress := newIngressForTest(hub)
	subscriptionID, events := hub.Subscribe()
	defer hub.Unsubscribe(subscriptionID)

	response := postHookPayload(t, ingress, map[string]any{
		"agent":       "opencode",
		"workspaceId": "ws-1",
		"tabId":       "tab-1",
		"paneId":      "pane-1",
		"event":       "Start",
	})
	if response.Code != http.StatusOK {
		t.Fatalf("expected status %d, got %d", http.StatusOK, response.Code)
	}

	published := drainHookEvents(t, events)
	var agentEvent *eventbus.Event
	for i := range published {
		if published[i].Topic == eventbus.TopicTerminalAgentChanged {
			agentEvent = &published[i]
			break
		}
	}
	if agentEvent == nil {
		topics := make([]string, len(published))
		for i, e := range published {
			topics[i] = e.Topic
		}
		t.Fatalf("terminalAgentChanged not published; got topics: %v", topics)
	}
	payload, ok := agentEvent.Payload.(map[string]any)
	if !ok {
		t.Fatalf("expected map payload, got %T", agentEvent.Payload)
	}
	if payload["tabId"] != "tab-1" || payload["agent"] != "opencode" {
		t.Fatalf("unexpected terminalAgentChanged payload: %#v", payload)
	}
}

func TestServeAgentHookPublishesTerminalAgentChangedOnStop(t *testing.T) {
	hub := eventbus.NewHub()
	ingress := newIngressForTest(hub)
	subscriptionID, events := hub.Subscribe()
	defer hub.Unsubscribe(subscriptionID)

	response := postHookPayload(t, ingress, map[string]any{
		"agent":       "opencode",
		"workspaceId": "ws-1",
		"tabId":       "tab-1",
		"paneId":      "pane-1",
		"event":       "Stop",
	})
	if response.Code != http.StatusOK {
		t.Fatalf("expected status %d, got %d", http.StatusOK, response.Code)
	}

	published := drainHookEvents(t, events)
	var agentEvent *eventbus.Event
	for i := range published {
		if published[i].Topic == eventbus.TopicTerminalAgentChanged {
			agentEvent = &published[i]
			break
		}
	}
	if agentEvent == nil {
		t.Fatalf("terminalAgentChanged not published")
	}
	payload, ok := agentEvent.Payload.(map[string]any)
	if !ok {
		t.Fatalf("expected map payload, got %T", agentEvent.Payload)
	}
	if payload["tabId"] != "tab-1" || payload["agent"] != "" {
		t.Fatalf("unexpected terminalAgentChanged payload on stop: %#v", payload)
	}
}

func TestServeAgentHookNoTerminalAgentChangedWhenTabIdMissing(t *testing.T) {
	hub := eventbus.NewHub()
	ingress := newIngressForTest(hub)
	subscriptionID, events := hub.Subscribe()
	defer hub.Unsubscribe(subscriptionID)

	// No tabId in payload — terminalAgentChanged must not be published.
	response := postHookPayload(t, ingress, map[string]any{
		"agent":       "opencode",
		"workspaceId": "ws-1",
		"paneId":      "pane-1",
		"event":       "Start",
	})
	if response.Code != http.StatusBadRequest {
		t.Fatalf("expected status %d (missing tabId), got %d", http.StatusBadRequest, response.Code)
	}

	// No events should be published for an invalid payload.
	select {
	case event := <-events:
		t.Fatalf("expected no events for invalid payload, got topic=%q", event.Topic)
	case <-time.After(50 * time.Millisecond):
		// correct — nothing published
	}
}

func TestServeAgentHookLaunchedPublishesTerminalAgentChangedButNoNotification(t *testing.T) {
	hub := eventbus.NewHub()
	ingress := newIngressForTest(hub)
	subscriptionID, events := hub.Subscribe()
	defer hub.Unsubscribe(subscriptionID)

	response := postHookPayload(t, ingress, map[string]any{
		"agent":       "opencode",
		"workspaceId": "ws-1",
		"tabId":       "tab-1",
		"paneId":      "pane-1",
		"event":       "Launched",
	})
	if response.Code != http.StatusOK {
		t.Fatalf("expected status %d, got %d", http.StatusOK, response.Code)
	}

	published := drainHookEvents(t, events)

	var agentEvent *eventbus.Event
	var notificationEvent *eventbus.Event
	for i := range published {
		if published[i].Topic == eventbus.TopicTerminalAgentChanged {
			agentEvent = &published[i]
		}
		if published[i].Topic == eventbus.TopicNotificationEvent {
			notificationEvent = &published[i]
		}
	}

	if agentEvent == nil {
		t.Fatal("terminalAgentChanged should be published for Launched event (tab icon)")
	}
	payload, ok := agentEvent.Payload.(map[string]any)
	if !ok {
		t.Fatalf("expected map payload, got %T", agentEvent.Payload)
	}
	if payload["tabId"] != "tab-1" || payload["agent"] != "opencode" {
		t.Fatalf("unexpected terminalAgentChanged payload: %#v", payload)
	}

	if notificationEvent != nil {
		t.Fatalf(
			"notificationEvent should NOT be published for Launched (no workspace spin), got: %#v",
			notificationEvent.Payload,
		)
	}
}

func TestServeAgentHookResumesRunningAfterPostToolUseWhileWaiting(t *testing.T) {
	hub := eventbus.NewHub()
	ingress := newIngressForTest(hub)
	subscriptionID, events := hub.Subscribe()
	defer hub.Unsubscribe(subscriptionID)

	for _, name := range []string{"PermissionRequest", "PostToolUse", "PostToolUse"} {
		postHookPayload(t, ingress, map[string]any{
			"agent": "claude", "workspaceId": "ws-1", "tabId": "tab-1", "paneId": "pane-1", "rawEventType": name,
		})
	}

	var types []string
	for len(types) < 2 {
		select {
		case event := <-events:
			if event.Topic != eventbus.TopicNotificationEvent {
				continue
			}
			payload := event.Payload.(map[string]any)
			types = append(types, payload["observerStatus"].(map[string]string)["normalizedEventType"])
		case <-time.After(100 * time.Millisecond):
			t.Fatalf("timed out, got %v", types)
		}
	}
	if types[0] != "wait_input" || types[1] != "start" {
		t.Fatalf("expected wait_input then start, got %v", types)
	}
	select {
	case event := <-events:
		if event.Topic == eventbus.TopicNotificationEvent {
			t.Fatalf("second PostToolUse should be silent, got %#v", event)
		}
	case <-time.After(50 * time.Millisecond):
	}
}

type recordedAgentKind struct{ tabID, agentKind string }

type fakeTerminalAgentRecorder struct {
	calls []recordedAgentKind
	turns []terminal.AgentTurn
}

func (f *fakeTerminalAgentRecorder) SetAgentTurnForTab(_ string, turn terminal.AgentTurn) {
	f.turns = append(f.turns, turn)
}

func (f *fakeTerminalAgentRecorder) SetAgentKindForTab(tabID, agentKind string) {
	f.calls = append(f.calls, recordedAgentKind{tabID: tabID, agentKind: agentKind})
}

func TestServeAgentHookRecordsTheTerminalAgentOnStartAndStop(t *testing.T) {
	terminals := &fakeTerminalAgentRecorder{}
	ingress := NewIngress(IngressDeps{Events: eventbus.NewHub(), Terminals: terminals})

	for _, event := range []string{"Start", "Stop"} {
		response := postHookPayload(t, ingress, map[string]any{
			"agent":       "opencode",
			"workspaceId": "ws-1",
			"tabId":       "tab-1",
			"paneId":      "pane-1",
			"event":       event,
		})
		if response.Code != http.StatusOK {
			t.Fatalf("%s: expected status %d, got %d", event, http.StatusOK, response.Code)
		}
	}

	wantTurns := []terminal.AgentTurn{terminal.AgentWorking, terminal.AgentIdle}
	if len(terminals.turns) != 2 || terminals.turns[0] != wantTurns[0] || terminals.turns[1] != wantTurns[1] {
		t.Fatalf("turns = %v, want working then idle", terminals.turns)
	}
	want := []recordedAgentKind{{tabID: "tab-1", agentKind: "opencode"}, {tabID: "tab-1", agentKind: ""}}
	if len(terminals.calls) != len(want) {
		t.Fatalf("expected %d recorded agents, got %#v", len(want), terminals.calls)
	}
	for i := range want {
		if terminals.calls[i] != want[i] {
			t.Fatalf("call %d: expected %#v, got %#v", i, want[i], terminals.calls[i])
		}
	}
}
