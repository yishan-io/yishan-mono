package hook

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
	"yishan/apps/cli/internal/agent/runstate"

	agentkind "yishan/apps/cli/internal/agent/kind"
	"yishan/apps/cli/internal/events"
)

type recordingTokenUsage struct {
	triggers []string
}

func (r *recordingTokenUsage) Trigger(agentKind string, source string) {
	r.triggers = append(r.triggers, agentKind+":"+source)
}

func TestServeAgentHookTriggersTokenUsageOnlyOnStop(t *testing.T) {
	tokenUsage := &recordingTokenUsage{}
	ingress := NewIngress(IngressDeps{Events: eventbus.NewHub(), TokenUsage: tokenUsage})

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

func TestServeAgentHookPublishesRunStateChanges(t *testing.T) {
	for _, tc := range []struct {
		name  string
		agent string
		field string
		event string
		want  runstate.State
	}{
		{"start", "codex", "event", "Start", runstate.Started},
		{"failed", "claude", "rawEventType", "Failed", runstate.Failed},
		{"waiting", "opencode", "event", "wait_input", runstate.Waiting},
	} {
		t.Run(tc.name, func(t *testing.T) {
			hub := eventbus.NewHub()
			ingress := newIngressForTest(hub)
			subscriptionID, events := hub.Subscribe()
			defer hub.Unsubscribe(subscriptionID)

			response := postHookPayload(t, ingress, map[string]any{
				"agent": tc.agent, "workspaceId": "ws-1", "tabId": "tab-1", "paneId": "pane-1", tc.field: tc.event,
			})
			if response.Code != http.StatusOK {
				t.Fatalf("expected status %d, got %d", http.StatusOK, response.Code)
			}
			changed, ok := runstate.Parse(readPublishedEvent(t, events))
			if !ok {
				t.Fatal("expected an agent.run.changed event")
			}
			want := runstate.Event{Agent: tc.agent, WorkspaceID: "ws-1", SessionID: "tab-1", PaneID: "pane-1",
				State: tc.want, OccurredAt: changed.OccurredAt}
			if changed != want || changed.OccurredAt == "" {
				t.Fatalf("event = %#v, want %#v", changed, want)
			}
		})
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

			changed, _ := runstate.Parse(readPublishedEvent(t, events))
			if changed.Agent != agent {
				t.Fatalf("expected agent %q, got %#v", agent, changed)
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

	changed, _ := runstate.Parse(readPublishedEvent(t, events))
	if changed.Agent != "cursor" {
		t.Fatalf("expected agent %q, got %#v", "cursor", changed)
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

// newIngressForTest builds a hook ingress with an event hub (token usage is
// nil; the ingress guards it).
func newIngressForTest(events *eventbus.Hub) *Ingress {
	return NewIngress(IngressDeps{Events: events})
}
