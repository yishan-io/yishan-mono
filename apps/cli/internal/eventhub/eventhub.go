// Package eventhub is the daemon's local event hub. Sources store events,
// rules match them, and every rule run lands in one run log. The policies
// (dedupe, filters, the rule switch, skip while running, skip own work) are
// applied in one place, when an event is ingested. The hub knows no concrete
// source or action: Automations (internal/automation) register them.
package eventhub

import (
	"encoding/json"
	"errors"
	"time"
)

// Rule statuses: the per-rule switch. Only active rules take automatic events.
const (
	StatusActive   = "active"
	StatusPaused   = "paused"
	StatusDisabled = "disabled"
)

// Run statuses. RunSkippedOffline only appears on runs from before the hub.
const (
	RunPending        = "pending"
	RunRunning        = "running"
	RunSucceeded      = "succeeded"
	RunFailed         = "failed"
	RunSkipped        = "skipped"
	RunSkippedOffline = "skipped_offline"
)

// Reasons a run was skipped.
const (
	// SkipStillRunning: the rule still runs for the same subject.
	SkipStillRunning = "still_running"
	// SkipInactive: the rule was paused or disabled when its event arrived.
	SkipInactive = "inactive"
	// SkipOwnWork: the event comes from what the rule itself started, so
	// running again could go on forever.
	SkipOwnWork = "own_work"
)

// Built-in sources and event types.
const (
	SourceSchedule = "schedule"
	SourceManual   = "manual"
	// SourceTest marks a replayed copy of an event, sent to one rule to test
	// it; the copy keeps the original's type, subject and payload.
	SourceTest      = "test"
	TypeScheduleDue = "schedule.due"
	TypeManualRun   = "manual.run"
)

// TimeLayout is the stored timestamp format (UTC, milliseconds), chosen so
// stored values sort lexically in time order.
const TimeLayout = "2006-01-02T15:04:05.000Z"

var (
	// ErrRuleNotFound reports a missing rule.
	ErrRuleNotFound = errors.New("rule not found")
	// ErrEventNotFound reports a missing event.
	ErrEventNotFound = errors.New("event not found")
	// ErrMissingDedupeKey reports an event without a dedupe key.
	ErrMissingDedupeKey = errors.New("event has no dedupe key")
)

// Event is something that happened, stored once per dedupe key.
type Event struct {
	ID     string
	Source string
	Type   string
	// Subject is what the event is about: a rule for schedule ticks, a pull
	// request URL. The skip-while-running policy is per subject.
	Subject string
	// RuleID addresses the event to one rule, whatever its filters; empty
	// matches every active rule of the source and type whose filters match.
	RuleID     string
	DedupeKey  string
	Payload    json.RawMessage
	OccurredAt string
	ReceivedAt string

	// ProjectIDs limits the event to the rules of these projects; empty
	// matches the rules of every project. It only matters while the event is
	// ingested and is not stored.
	ProjectIDs []string
	// OriginRuleIDs are the rules whose own runs led to the event (a pull
	// request from a workspace a rule created); these rules skip it. Not
	// stored either.
	OriginRuleIDs []string
}

// Rule is a trigger (source, type, filters) and an action, with a switch.
type Rule struct {
	ID            string
	ProjectID     string
	NodeID        string
	Name          string
	Status        string
	TriggerSource string
	TriggerType   string
	TriggerConfig json.RawMessage
	Filters       json.RawMessage
	ActionKind    string
	ActionConfig  json.RawMessage
	CreatedAt     string
	UpdatedAt     string
}

// Run is one decision of one rule for one event: it ran, or a policy
// skipped it.
type Run struct {
	ID           string
	RuleID       string
	EventID      string
	ProjectID    string
	NodeID       string
	Subject      string
	Status       string
	SkipReason   *string
	StartedAt    *string
	FinishedAt   *string
	ResponseBody *string
	ErrorCode    *string
	ErrorMessage *string
	ErrorDetails *string
	SessionID    *string
	AgentKind    *string
	// WorkspaceID is the workspace the action created or ran in, when it
	// reports one.
	WorkspaceID *string
	CreatedAt   string
	// Prompt is what the action ran, after event variables; nil until the
	// run finishes, and for actions without a prompt.
	Prompt *string
	// Source, EventType, Payload and OccurredAt come from the run's event.
	Source     string
	EventType  string
	Payload    json.RawMessage
	OccurredAt string
}

// RuleState is a rule with what the hub knows about it.
type RuleState struct {
	Rule Rule
	// Cursor is the rule's source cursor (the schedule's next occurrence).
	Cursor *string
	// LastFiredAt is when the newest event of the rule's own source that
	// started a run happened.
	LastFiredAt *string
	// LastRun is the newest finished run that was not skipped.
	LastRun *Run
}

// Ingested is what the hub did with an event.
type Ingested struct {
	// Duplicate reports a known dedupe key: nothing was stored or started.
	Duplicate bool
	// Runs are the new runs, one per matched rule, skipped ones included.
	Runs []Run
}

// Result is the terminal outcome of a run's action.
type Result struct {
	Status       string
	ResponseBody string
	ErrorCode    string
	ErrorMessage string
	SessionID    string
	AgentKind    string
	WorkspaceID  string
	// Prompt is what the action ran, after event variables.
	Prompt string
}

// FormatTime renders t in TimeLayout.
func FormatTime(t time.Time) string {
	return t.UTC().Format(TimeLayout)
}

// ParseTime parses a stored timestamp.
func ParseTime(value string) (time.Time, error) {
	parsed, err := time.Parse(time.RFC3339Nano, value)
	if err != nil {
		return time.Time{}, err
	}
	return parsed.UTC(), nil
}
