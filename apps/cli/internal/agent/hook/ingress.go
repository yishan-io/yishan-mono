// Package hook owns the agent hook HTTP ingress (the pi notify bridge): it
// normalizes hook payloads, triggers token-usage collection, records agent
// usage per workspace, summarizes memory on agent stop, and publishes
// frontend notifications. It is the transport adapter for hook events; the
// node.Service delegates its ServeAgentHook handler here.
package hook

import (
	"encoding/json"
	"net/http"
	"strings"
	"sync"

	"yishan/apps/cli/internal/events"
	"yishan/apps/cli/internal/workspace/instance"
)

// AgentHookIngestPath is the HTTP path the daemon serves the hook ingress on.
const AgentHookIngestPath = "/v1/agent-hook/ingest"

// IngressDeps wires the hook ingress. It needs only the application services
// the hook pipeline touches: token usage triggers, memory summarization, the
// frontend event hub, and the workspace registry for path/project resolution.
type IngressDeps struct {
	Events     *eventbus.Hub
	TokenUsage UsageTrigger
	Memory     MemorySummarizer
	Registry   *instance.Registry
	// Usage records which agents ran in each workspace for close-time summarization.
	Usage UsageRecorder
	// Terminals records the agent running in a terminal tab, so terminal
	// session listings report it. Optional.
	Terminals TerminalAgentRecorder
}

// UsageTrigger requests a token usage scan.
type UsageTrigger interface {
	Trigger(agentKind, source string)
}

// MemorySummarizer handles summaries after a session stops.
type MemorySummarizer interface {
	SummarizeSession(agent, worktreePath, projectID string)
	MaybeRunDailyPersonaBatch(agent string)
}

// UsageRecorder records agent activity for a workspace.
type UsageRecorder interface {
	Record(workspaceID, agent string)
}

// TerminalAgentRecorder is the part of the terminal manager the ingress uses.
type TerminalAgentRecorder interface {
	SetAgentKindForTab(tabID, agentKind string)
}

// Ingress is the agent hook HTTP handler.
type Ingress struct {
	events     *eventbus.Hub
	tokenUsage UsageTrigger
	memory     MemorySummarizer
	registry   *instance.Registry
	usage      UsageRecorder
	terminals  TerminalAgentRecorder

	// waiting records sessions last seen in wait_input. A per-tool event
	// (PostToolUse*) arriving for such a session means the user answered the
	// question/approval and the agent resumed, so it is promoted to "start".
	waitingMu sync.Mutex
	waiting   map[string]bool
}

// NewIngress builds the hook ingress.
func NewIngress(deps IngressDeps) *Ingress {
	return &Ingress{
		events:     deps.Events,
		tokenUsage: deps.TokenUsage,
		memory:     deps.Memory,
		registry:   deps.Registry,
		usage:      deps.Usage,
		terminals:  deps.Terminals,
		waiting:    map[string]bool{},
	}
}

// trackWaitingState promotes a per-tool event to "start" when the session was
// waiting for input, and keeps the waiting set in sync with lifecycle events.
func (i *Ingress) trackWaitingState(event *normalizedHookEvent) {
	i.waitingMu.Lock()
	defer i.waitingMu.Unlock()
	switch event.eventType {
	case "wait_input":
		i.waiting[event.sessionKey] = true
	case "start", "stop":
		delete(i.waiting, event.sessionKey)
	case "unknown":
		if isPerToolHookEvent(strings.ToLower(strings.TrimSpace(event.rawEventType))) && i.waiting[event.sessionKey] {
			delete(i.waiting, event.sessionKey)
			event.eventType = "start"
		}
	}
}

type hookIngressEvent struct {
	Agent        string         `json:"agent"`
	RawEventType string         `json:"rawEventType"`
	Event        string         `json:"event"`
	EventType    string         `json:"eventType"`
	HookEvent    string         `json:"hookEventName"`
	HookEventAlt string         `json:"hook_event_name"`
	Type         string         `json:"type"`
	WorkspaceID  string         `json:"workspaceId"`
	TabID        string         `json:"tabId"`
	PaneID       string         `json:"paneId"`
	Payload      map[string]any `json:"payload"`
	PayloadRaw   string         `json:"payloadRaw"`
}

type normalizedHookEvent struct {
	agent        string
	rawEventType string
	eventType    string
	workspaceID  string
	tabID        string
	paneID       string
	sessionKey   string
}

// ServeHTTP handles the agent hook ingress.
func (i *Ingress) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}

	var payload hookIngressEvent
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	if payload.PayloadRaw != "" {
		var rawPayload hookIngressEvent
		if err := json.Unmarshal([]byte(payload.PayloadRaw), &rawPayload); err == nil {
			payload = mergeHookIngressPayload(payload, rawPayload)
		}
	}

	if isBrowserURLEvent(payload) {
		i.handleBrowserURLEvent(w, payload)
		return
	}

	event, ok := normalizeHookIngressPayload(payload)
	if !ok {
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	i.trackWaitingState(&event)
	if i.tokenUsage != nil && event.eventType == "stop" {
		i.tokenUsage.Trigger(event.agent, "hook-stop")
	}

	i.usage.Record(event.workspaceID, event.agent)

	if event.eventType == "stop" && i.memory != nil {
		if ws, ok := i.registry.Get(event.workspaceID); ok {
			i.memory.SummarizeSession(event.agent, ws.Path, ws.ProjectID)
		}
		// Trigger the daily persona batch independently of workspace lookup — persona
		// extraction is user-level (not workspace-level) so it fires on every stop.
		i.memory.MaybeRunDailyPersonaBatch(event.agent)
	}

	if notification := buildHookNotificationPayload(event); notification != nil {
		i.events.Publish(eventbus.Event{Topic: eventbus.TopicNotificationEvent, Payload: notification})
	}

	if event.tabID != "" && (event.eventType == "start" || event.eventType == "stop" || event.eventType == "launched") {
		agentForEvent := event.agent
		if event.eventType == "stop" {
			agentForEvent = ""
		}
		if i.terminals != nil {
			i.terminals.SetAgentKindForTab(event.tabID, agentForEvent)
		}
		i.events.Publish(eventbus.Event{
			Topic: eventbus.TopicTerminalAgentChanged,
			Payload: map[string]any{
				"tabId": event.tabID,
				"agent": agentForEvent,
			},
		})
	}

	w.WriteHeader(http.StatusOK)
}
