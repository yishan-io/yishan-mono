package scheduledjob

import (
	"fmt"
	"slices"
	"strings"
	"time"

	agentkind "yishan/apps/cli/internal/agent/kind"
	"yishan/apps/cli/internal/eventhub"
	"yishan/apps/cli/internal/eventhub/agentaction"
	"yishan/apps/cli/internal/eventhub/schedule"
)

// Job statuses are the rule switch. Deleted jobs are removed rather than
// kept as a status.
const (
	StatusActive   = eventhub.StatusActive
	StatusPaused   = eventhub.StatusPaused
	StatusDisabled = eventhub.StatusDisabled
)

// Run statuses and triggers on the wire. A run's trigger is the source of
// the event that started it.
const (
	RunPending        = eventhub.RunPending
	RunRunning        = eventhub.RunRunning
	RunSucceeded      = eventhub.RunSucceeded
	RunFailed         = eventhub.RunFailed
	RunSkippedOffline = eventhub.RunSkippedOffline
	TriggerManual     = eventhub.SourceManual
	TriggerSchedule   = eventhub.SourceSchedule
)

// DefaultAgentKind is the agent used when a job names none.
const DefaultAgentKind = agentkind.Yishan

// Field limits, matching api-service validation.
const (
	maxNameLength     = 120
	maxPromptLength   = 4096
	maxModelLength    = 120
	maxCommandLength  = 2048
	maxCronLength     = 120
	maxTimezoneLength = 120
	maxTimeoutSeconds = 24 * 60 * 60
)

// ErrJobNotFound reports a missing job.
var ErrJobNotFound = eventhub.ErrRuleNotFound

// Job is one scheduled agent run definition. JSON names match the wire shape
// the desktop already consumes.
type Job struct {
	ID               string  `json:"id"`
	ProjectID        string  `json:"projectId"`
	NodeID           string  `json:"nodeId"`
	Name             string  `json:"name"`
	AgentKind        string  `json:"agentKind"`
	Prompt           string  `json:"prompt"`
	Model            *string `json:"model"`
	Command          *string `json:"command"`
	CronExpression   string  `json:"cronExpression"`
	Timezone         string  `json:"timezone"`
	TimeoutSeconds   int     `json:"timeoutSeconds"`
	Status           string  `json:"status"`
	NextRunAt        string  `json:"nextRunAt"`
	LastScheduledFor *string `json:"lastScheduledFor"`
	LastRunAt        *string `json:"lastRunAt"`
	LastRunStatus    *string `json:"lastRunStatus"`
	LastErrorCode    *string `json:"lastErrorCode"`
	LastErrorMessage *string `json:"lastErrorMessage"`
	CreatedAt        string  `json:"createdAt"`
	UpdatedAt        string  `json:"updatedAt"`
}

// Run is one execution of a job.
type Run struct {
	ID           string  `json:"id"`
	JobID        string  `json:"jobId"`
	ProjectID    string  `json:"projectId"`
	NodeID       string  `json:"nodeId"`
	ScheduledFor string  `json:"scheduledFor"`
	Trigger      string  `json:"trigger"`
	StartedAt    *string `json:"startedAt"`
	FinishedAt   *string `json:"finishedAt"`
	Status       string  `json:"status"`
	ResponseBody *string `json:"responseBody"`
	ErrorCode    *string `json:"errorCode"`
	ErrorMessage *string `json:"errorMessage"`
	ErrorDetails *string `json:"-"`
	// SessionID names the agent session the run ran in, for agents whose
	// sessions can be opened (the Yishan agent, Claude Code); nil for the others.
	SessionID *string `json:"sessionId"`
	// AgentKind is the agent the run ran, which the job may since have
	// changed; nil until the run finishes, and for runs from before it was kept.
	AgentKind *string `json:"agentKind"`
	CreatedAt string  `json:"createdAt"`
}

// Definition holds the user-editable fields of a job.
type Definition struct {
	Name           string
	AgentKind      string
	Prompt         string
	Model          *string
	Command        *string
	CronExpression string
	Timezone       string
	// TimeoutSeconds bounds each run; zero is DefaultTimeout.
	TimeoutSeconds int
}

// Normalize trims the definition, applies defaults and validates it.
func (definition Definition) Normalize() (Definition, error) {
	definition.Name = strings.TrimSpace(definition.Name)
	definition.Prompt = strings.TrimSpace(definition.Prompt)
	definition.CronExpression = strings.TrimSpace(definition.CronExpression)
	definition.Timezone = strings.TrimSpace(definition.Timezone)
	definition.Model, definition.Command = trimOptional(definition.Model), trimOptional(definition.Command)
	if definition.Timezone == "" {
		definition.Timezone = "UTC"
	}
	if definition.AgentKind == "" {
		definition.AgentKind = DefaultAgentKind
	}
	if definition.TimeoutSeconds == 0 {
		definition.TimeoutSeconds = int(agentaction.DefaultTimeout / time.Second)
	}
	return definition, definition.validate()
}

func (definition Definition) validate() error {
	for _, field := range []struct {
		label string
		value string
		max   int
	}{
		{"name", definition.Name, maxNameLength}, {"prompt", definition.Prompt, maxPromptLength},
		{
			"cronExpression",
			definition.CronExpression,
			maxCronLength,
		}, {"timezone", definition.Timezone, maxTimezoneLength},
	} {
		if field.value == "" || len([]rune(field.value)) > field.max {
			return fmt.Errorf("%s must be 1-%d characters", field.label, field.max)
		}
	}
	if err := validateOptional("model", definition.Model, maxModelLength); err != nil {
		return err
	}
	if err := validateOptional("command", definition.Command, maxCommandLength); err != nil {
		return err
	}
	if definition.AgentKind != agentkind.Yishan && !slices.Contains(agentkind.All, definition.AgentKind) {
		return fmt.Errorf("unsupported agent kind %q", definition.AgentKind)
	}
	if definition.TimeoutSeconds < 1 || definition.TimeoutSeconds > maxTimeoutSeconds {
		return fmt.Errorf("timeoutSeconds must be 1-%d", maxTimeoutSeconds)
	}
	_, err := schedule.NextRunAt(definition.CronExpression, definition.Timezone, time.Now())
	return err
}

func validateOptional(label string, value *string, maxLength int) error {
	if value != nil && len([]rune(*value)) > maxLength {
		return fmt.Errorf("%s must be at most %d characters", label, maxLength)
	}
	return nil
}

func trimOptional(value *string) *string {
	if value == nil {
		return nil
	}
	trimmed := strings.TrimSpace(*value)
	if trimmed == "" {
		return nil
	}
	return &trimmed
}
