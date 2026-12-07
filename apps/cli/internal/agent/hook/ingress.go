// Package hook owns the agent hook HTTP ingress (the pi notify bridge): it
// normalizes hook payloads, triggers token-usage collection, and publishes
// frontend notifications. It is the transport adapter for hook events; the
// node.Service delegates its ServeAgentHook handler here.
package hook

import (
	"encoding/json"
	"net/http"
	"strings"
	"sync"
	"yishan/apps/cli/internal/terminal"

	"yishan/apps/cli/internal/events"
)

// IngestPath is the HTTP path the daemon serves the hook ingress on.
const IngestPath = "/v1/agent-hook/ingest"

// IngressDeps wires the hook ingress. It needs only the application services
// the hook pipeline touches: token usage triggers and the frontend event hub.
type IngressDeps struct {
	Events     *eventbus.Hub
	TokenUsage UsageTrigger
	// Terminals records the agent running in a terminal tab, so terminal
	// session listings report it. Optional.
	Terminals TerminalAgentRecorder
	// PullRequests tracks the pull requests agents open with `gh pr create`.
	// Optional.
	PullRequests PullRequestWatcher
}

// UsageTrigger requests a token usage scan.
type UsageTrigger interface {
	Trigger(agentKind, source string)
}

// TerminalAgentRecorder is the part of the terminal manager the ingress uses.
type TerminalAgentRecorder interface {
	SetAgentKindForTab(tabID, agentKind string)
	// SetAgentTurnForTab records whether the tab's agent waits for a prompt,
	// works, or waits for the user to answer it.
	SetAgentTurnForTab(tabID string, turn terminal.AgentTurn)
}

// Ingress is the agent hook HTTP handler.
type Ingress struct {
	events     *eventbus.Hub
	tokenUsage UsageTrigger
	terminals  TerminalAgentRecorder
	// pullRequests registers detected pull requests; register runs each
	// registration (in the background; inline in tests).
	pullRequests PullRequestWatcher
	register     func(func())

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
		terminals:  deps.Terminals,
		waiting:    map[string]bool{},

		pullRequests: deps.PullRequests,
		register:     func(run func()) { go run() },
	}
}

// agentTurns maps the lifecycle events that tell where a terminal agent is in
// its turn.
var agentTurns = map[string]terminal.AgentTurn{
	"launched":   terminal.AgentIdle,
	"stop":       terminal.AgentIdle,
	"start":      terminal.AgentWorking,
	"wait_input": terminal.AgentWaitingForUser,
}

func (i *Ingress) recordAgentTurn(event normalizedEvent) {
	turn, ok := agentTurns[event.eventType]
	if ok && event.tabID != "" && i.terminals != nil {
		i.terminals.SetAgentTurnForTab(event.tabID, turn)
	}
}

// trackWaitingState promotes a per-tool event to "start" when the session was
// waiting for input, and keeps the waiting set in sync with lifecycle events.
func (i *Ingress) trackWaitingState(event *normalizedEvent) {
	i.waitingMu.Lock()
	defer i.waitingMu.Unlock()
	switch event.eventType {
	case "wait_input":
		i.waiting[event.sessionKey] = true
	case "start", "stop":
		delete(i.waiting, event.sessionKey)
	case "unknown":
		if isPerToolHookEvent(strings.ToLower(event.rawEventType)) && i.waiting[event.sessionKey] {
			delete(i.waiting, event.sessionKey)
			event.eventType = "start"
		}
	}
}

type ingressEvent struct {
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

type normalizedEvent struct {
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

	var payload ingressEvent
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	if isPullRequestCreatedEvent(payload) {
		i.handlePullRequestCreated(w, payload)
		return
	}
	if payload.PayloadRaw != "" {
		var rawPayload ingressEvent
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

	if notification := buildHookNotificationPayload(event); notification != nil {
		i.events.Publish(eventbus.Event{Topic: eventbus.TopicNotificationEvent, Payload: notification})
	}

	i.recordAgentTurn(event)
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
