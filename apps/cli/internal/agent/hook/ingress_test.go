package hook

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	agentkind "yishan/apps/cli/internal/agent/kind"
	"yishan/apps/cli/internal/events"
)

type recordingTokenUsage struct {
	triggers []string
}

type stubUsageRecorder struct{}

func (stubUsageRecorder) Record(string, string) {}

func (r *recordingTokenUsage) Trigger(agentKind string, source string) {
	r.triggers = append(r.triggers, agentKind+":"+source)
}

func TestServeAgentHookTriggersTokenUsageOnlyOnStop(t *testing.T) {
	tokenUsage := &recordingTokenUsage{}
	ingress := NewIngress(IngressDeps{Events: eventbus.NewHub(), TokenUsage: tokenUsage, Usage: stubUsageRecorder{}})

	for _, event := range []string{"Start", "PostToolUse", "Stop"} {
		response := postHookPayload(t, ingress, map[string]any{
			"agent": "pi", "workspaceId": "ws-1", "tabId": "tab-1", "paneId": "pane-1", "event": event,
		})
		if response.Code != http.StatusOK {
			t.Fatalf("expected status %d for %s, got %d", http.StatusOK, event, response.Code)
		}
	}

	if len(tokenUsage.triggers) != 1 || tokenUsage.triggers[0] != "pi:hook-stop" {
		t.Fatalf("expected only stop hook trigger, got %#v", tokenUsage.triggers)
	}
}

func TestServeAgentHookPublishesStartNotificationEvent(t *testing.T) {
	hub := eventbus.NewHub()
	ingress := newIngressForTest(hub)
	subscriptionID, events := hub.Subscribe()
	defer hub.Unsubscribe(subscriptionID)

	response := postHookPayload(t, ingress, map[string]any{
		"agent":       "codex",
		"workspaceId": "ws-1",
		"tabId":       "tab-1",
		"paneId":      "pane-1",
		"event":       "Start",
	})
	if response.Code != http.StatusOK {
		t.Fatalf("expected status %d, got %d", http.StatusOK, response.Code)
	}

	event := readPublishedEvent(t, events)
	if event.Topic != eventbus.TopicNotificationEvent {
		t.Fatalf("expected notificationEvent topic, got %q", event.Topic)
	}
	payload, ok := event.Payload.(map[string]any)
	if !ok {
		t.Fatalf("expected map payload, got %T", event.Payload)
	}
	if payload["title"] != "Run Started" || payload["agent"] != "codex" || payload["workspaceId"] != "ws-1" ||
		payload["silent"] != true {
		t.Fatalf("unexpected payload: %#v", payload)
	}
	observerStatus, ok := payload["observerStatus"].(map[string]string)
	if !ok {
		t.Fatalf("expected observer status payload, got %#v", payload["observerStatus"])
	}
	if observerStatus["normalizedEventType"] != "start" || observerStatus["sessionKey"] != "ws-1:tab-1:pane-1" {
		t.Fatalf("unexpected observer status: %#v", observerStatus)
	}
}

func TestServeAgentHookPublishesFailedNotificationEvent(t *testing.T) {
	hub := eventbus.NewHub()
	ingress := newIngressForTest(hub)
	subscriptionID, events := hub.Subscribe()
	defer hub.Unsubscribe(subscriptionID)

	response := postHookPayload(t, ingress, map[string]any{
		"agent":        "claude",
		"workspaceId":  "ws-1",
		"tabId":        "tab-1",
		"paneId":       "pane-1",
		"rawEventType": "Failed",
	})
	if response.Code != http.StatusOK {
		t.Fatalf("expected status %d, got %d", http.StatusOK, response.Code)
	}

	event := readPublishedEvent(t, events)
	payload, ok := event.Payload.(map[string]any)
	if !ok {
		t.Fatalf("expected map payload, got %T", event.Payload)
	}
	if payload["title"] != "Run Failed" || payload["tone"] != "error" ||
		payload["notificationEventType"] != "run-failed" {
		t.Fatalf("unexpected payload: %#v", payload)
	}
	if _, ok := payload["showSystemNotification"]; ok {
		t.Fatalf("expected renderer to resolve system notification preference, got %#v", payload)
	}
}

func TestServeAgentHookSilencesPerToolFailureEvents(t *testing.T) {
	hub := eventbus.NewHub()
	ingress := newIngressForTest(hub)
	subscriptionID, events := hub.Subscribe()
	defer hub.Unsubscribe(subscriptionID)

	response := postHookPayload(t, ingress, map[string]any{
		"agent":        "claude",
		"workspaceId":  "ws-1",
		"tabId":        "tab-1",
		"paneId":       "pane-1",
		"rawEventType": "PostToolUseFailure",
	})
	if response.Code != http.StatusOK {
		t.Fatalf("expected status %d, got %d", http.StatusOK, response.Code)
	}

	// PostToolUseFailure is a per-tool event — it should not produce a notification.
	select {
	case event := <-events:
		t.Fatalf("expected no notification for PostToolUseFailure, got topic=%q", event.Topic)
	case <-time.After(50 * time.Millisecond):
		// No event published — correct.
	}
}

func TestServeAgentHookPublishesPendingQuestionNotificationEvent(t *testing.T) {
	hub := eventbus.NewHub()
	ingress := newIngressForTest(hub)
	subscriptionID, events := hub.Subscribe()
	defer hub.Unsubscribe(subscriptionID)

	response := postHookPayload(t, ingress, map[string]any{
		"agent":       "opencode",
		"workspaceId": "ws-1",
		"tabId":       "tab-1",
		"paneId":      "pane-1",
		"event":       "wait_input",
	})
	if response.Code != http.StatusOK {
		t.Fatalf("expected status %d, got %d", http.StatusOK, response.Code)
	}

	event := readPublishedEvent(t, events)
	payload, ok := event.Payload.(map[string]any)
	if !ok {
		t.Fatalf("expected map payload, got %T", event.Payload)
	}
	if payload["title"] != "Input Required" || payload["tone"] != "error" ||
		payload["notificationEventType"] != "pending-question" {
		t.Fatalf("unexpected payload: %#v", payload)
	}
}

func TestServeAgentHookNormalizesSupportedAgentNames(t *testing.T) {
	for _, agent := range agentkind.All {
		t.Run(agent, func(t *testing.T) {
			hub := eventbus.NewHub()
			ingress := newIngressForTest(hub)
			subscriptionID, events := hub.Subscribe()
			defer hub.Unsubscribe(subscriptionID)

			response := postHookPayload(t, ingress, map[string]any{
				"agent":       agent,
				"workspaceId": "ws-1",
				"tabId":       "tab-1",
				"paneId":      "pane-1",
				"event":       "Start",
			})
			if response.Code != http.StatusOK {
				t.Fatalf("expected status %d, got %d", http.StatusOK, response.Code)
			}

			event := readPublishedEvent(t, events)
			payload, ok := event.Payload.(map[string]any)
			if !ok {
				t.Fatalf("expected map payload, got %T", event.Payload)
			}
			if payload["agent"] != agent {
				t.Fatalf("expected agent %q, got %#v", agent, payload["agent"])
			}
		})
	}
}

func TestServeAgentHookNormalizesCursorAgentAlias(t *testing.T) {
	hub := eventbus.NewHub()
	ingress := newIngressForTest(hub)
	subscriptionID, events := hub.Subscribe()
	defer hub.Unsubscribe(subscriptionID)

	response := postHookPayload(t, ingress, map[string]any{
		"agent":       "cursor-agent",
		"workspaceId": "ws-1",
		"tabId":       "tab-1",
		"paneId":      "pane-1",
		"event":       "Stop",
	})
	if response.Code != http.StatusOK {
		t.Fatalf("expected status %d, got %d", http.StatusOK, response.Code)
	}

	event := readPublishedEvent(t, events)
	payload, ok := event.Payload.(map[string]any)
	if !ok {
		t.Fatalf("expected map payload, got %T", event.Payload)
	}
	if payload["agent"] != "cursor" {
		t.Fatalf("expected agent %q, got %q", "cursor", payload["agent"])
	}
}

func TestServeAgentHookRejectsInvalidPayload(t *testing.T) {
	hub := eventbus.NewHub()
	ingress := newIngressForTest(hub)
	response := postHookPayload(t, ingress, map[string]any{"event": "Start"})

	if response.Code != http.StatusBadRequest {
		t.Fatalf("expected status %d, got %d", http.StatusBadRequest, response.Code)
	}
}

func postHookPayload(t *testing.T, handler http.Handler, payload map[string]any) *httptest.ResponseRecorder {
	t.Helper()
	body, err := json.Marshal(payload)
	if err != nil {
		t.Fatalf("marshal payload: %v", err)
	}

	request := httptest.NewRequest(http.MethodPost, IngestPath, bytes.NewReader(body))
	request.Header.Set("content-type", "application/json")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	return response
}

func readPublishedEvent(t *testing.T, events <-chan eventbus.Event) eventbus.Event {
	t.Helper()
	select {
	case event := <-events:
		return event
	case <-time.After(time.Second):
		t.Fatal("timed out waiting for frontend event")
	}
	return eventbus.Event{}
}

// drainHookEvents reads all events published within a short window.
func drainHookEvents(t *testing.T, events <-chan eventbus.Event) []eventbus.Event {
	t.Helper()
	var collected []eventbus.Event
	for {
		select {
		case event := <-events:
			collected = append(collected, event)
		case <-time.After(50 * time.Millisecond):
			return collected
		}
	}
}

// newIngressForTest builds a hook ingress with an event hub (token usage,
// memory, and registry are nil; the ingress guards them).
func newIngressForTest(events *eventbus.Hub) *Ingress {
	return NewIngress(IngressDeps{
		Events: events,
		Usage:  stubUsageRecorder{},
	})
}
