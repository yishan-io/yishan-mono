package automation

import (
	"encoding/json"

	agentkind "yishan/apps/cli/internal/agent/kind"
	"yishan/apps/cli/internal/automation/actions/delegation"
	"yishan/apps/cli/internal/automation/actions/runagent"
	"yishan/apps/cli/internal/automation/sources/webhook"
	"yishan/apps/cli/internal/eventhub"
	"yishan/apps/cli/internal/rpc"
)

// Automation statuses are the rule switch. Deleted automations are removed
// rather than kept as a status.
const (
	StatusActive   = eventhub.StatusActive
	StatusPaused   = eventhub.StatusPaused
	StatusDisabled = eventhub.StatusDisabled
)

// Run statuses on the wire.
const (
	RunPending        = eventhub.RunPending
	RunRunning        = eventhub.RunRunning
	RunSucceeded      = eventhub.RunSucceeded
	RunFailed         = eventhub.RunFailed
	RunSkipped        = eventhub.RunSkipped
	RunSkippedOffline = eventhub.RunSkippedOffline
)

// Trigger sources and action kinds an automation can have.
const (
	TriggerSchedule = eventhub.SourceSchedule
	TriggerWebhook  = webhook.Source
	ActionAgentRun  = runagent.Kind
	ActionDelegate  = delegation.Kind
)

// DefaultAgentKind is the agent used when an automation names none.
const DefaultAgentKind = agentkind.Yishan

// ErrAutomationNotFound reports a missing automation.
var ErrAutomationNotFound = eventhub.ErrRuleNotFound

// Automation is a rule of the local event hub: a trigger, an action and a
// switch, with what the hub knows about its runs.
type Automation struct {
	ID        string  `json:"id"`
	ProjectID string  `json:"projectId"`
	NodeID    string  `json:"nodeId"`
	Name      string  `json:"name"`
	Status    string  `json:"status"`
	Trigger   Trigger `json:"trigger"`
	Action    Action  `json:"action"`
	// NextFireAt is when the trigger fires next (a schedule's next
	// occurrence); nil for triggers that wait for outside events.
	NextFireAt *string `json:"nextFireAt"`
	// LastFiredAt is when the newest event of the trigger's own source that
	// started a run happened.
	LastFiredAt *string  `json:"lastFiredAt"`
	LastRun     *LastRun `json:"lastRun"`
	CreatedAt   string   `json:"createdAt"`
	UpdatedAt   string   `json:"updatedAt"`
}

// Trigger is what starts an automation. Source and Type name the events it
// takes; a schedule has Schedule, an event trigger has Filters.
type Trigger struct {
	Source   string                        `json:"source"`
	Type     string                        `json:"type"`
	Schedule *Schedule                     `json:"schedule,omitempty"`
	Filters  *rpc.AutomationTriggerFilters `json:"filters,omitempty"`
}

// Schedule is a schedule trigger's settings.
type Schedule struct {
	CronExpression string `json:"cronExpression"`
	Timezone       string `json:"timezone"`
	CatchUp        string `json:"catchUp"`
}

// Action is what an automation does; one settings field per kind is set.
type Action struct {
	Kind     string                  `json:"kind"`
	AgentRun *AgentRun               `json:"agentRun,omitempty"`
	Delegate *rpc.AutomationDelegate `json:"delegate,omitempty"`
}

// AgentRun is an agent_run action's settings.
type AgentRun struct {
	AgentKind      string  `json:"agentKind"`
	Prompt         string  `json:"prompt"`
	Model          *string `json:"model"`
	Command        *string `json:"command"`
	TimeoutSeconds int     `json:"timeoutSeconds"`
}

// LastRun is the newest finished run that was not skipped.
type LastRun struct {
	Status       string  `json:"status"`
	FinishedAt   *string `json:"finishedAt"`
	ErrorCode    *string `json:"errorCode"`
	ErrorMessage *string `json:"errorMessage"`
}

// Event is an event of the hub as clients see it.
type Event struct {
	ID         string          `json:"id"`
	Source     string          `json:"source"`
	Type       string          `json:"type"`
	Subject    string          `json:"subject"`
	OccurredAt string          `json:"occurredAt"`
	Payload    json.RawMessage `json:"payload"`
	// ReplayOf is the event a test run replayed; nil for other events.
	ReplayOf *string `json:"replayOf"`
}

// Run is one decision of an automation for one event: it ran, or a policy
// skipped it.
type Run struct {
	ID           string `json:"id"`
	AutomationID string `json:"automationId"`
	ProjectID    string `json:"projectId"`
	NodeID       string `json:"nodeId"`
	Status       string `json:"status"`
	// SkipReason says why a skipped run did not run: "still_running",
	// "inactive" or "loop_guard".
	SkipReason *string `json:"skipReason"`
	Event      Event   `json:"event"`
	// Prompt is the prompt the agent ran, after event variables.
	Prompt       *string `json:"prompt"`
	StartedAt    *string `json:"startedAt"`
	FinishedAt   *string `json:"finishedAt"`
	ResponseBody *string `json:"responseBody"`
	ErrorCode    *string `json:"errorCode"`
	ErrorMessage *string `json:"errorMessage"`
	ErrorDetails *string `json:"-"`
	// SessionID names the agent session the run ran in, for agents whose
	// sessions can be opened (the Yishan agent, Claude Code); nil for the others.
	SessionID *string `json:"sessionId"`
	// WorkspaceID is the workspace a delegate run created; nil for others.
	WorkspaceID *string `json:"workspaceId"`
	// AgentKind is the agent the run ran, which the automation may since
	// have changed; nil until the run finishes.
	AgentKind *string `json:"agentKind"`
	CreatedAt string  `json:"createdAt"`
}

// RunNowResult acknowledges a started run and returns its record.
type RunNowResult struct {
	OK  bool `json:"ok"`
	Run Run  `json:"run"`
}

// TriggerType is a kind of trigger the daemon offers, with the event
// variables a prompt can use.
type TriggerType struct {
	Source    string     `json:"source"`
	Type      string     `json:"type"`
	Variables []Variable `json:"variables"`
}

// Variable is one {{event.<name>}} prompt variable.
type Variable struct {
	Name        string `json:"name"`
	Description string `json:"description"`
}

// triggerTypes is the trigger catalog. Every event also has source, type
// and subject, which are not listed.
var triggerTypes = []TriggerType{{
	Source: eventhub.SourceSchedule, Type: eventhub.TypeScheduleDue,
	Variables: []Variable{{
		Name:        "event.occurredAt",
		Description: "When the run was due (manual and test runs: when they were started), UTC, ISO 8601.",
	}},
}, {
	Source: webhook.Source, Type: webhook.Type,
	Variables: []Variable{
		{Name: "event.body", Description: "The request body (its first 32 KiB), quoted as untrusted data in prompts."},
		{Name: "event.type", Description: "The event type: \"type\" in the JSON body."},
		{Name: "event.contentType", Description: "The content type of the request body."},
		{Name: "event.hook", Description: "The label of the webhook that received the request."},
		{Name: "event.occurredAt", Description: "When the request was received, UTC, ISO 8601."},
	},
}}

// Filters are the hub's filters by trigger source.
var Filters = map[string]eventhub.FilterFunc{webhook.Source: webhook.Matches}
