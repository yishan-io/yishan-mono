package automation

import (
	"fmt"
	"slices"
	"strings"
	"time"

	agentkind "yishan/apps/cli/internal/agent/kind"
	"yishan/apps/cli/internal/eventhub/agentaction"
	"yishan/apps/cli/internal/eventhub/schedule"
	"yishan/apps/cli/internal/rpc"
)

// Field limits, matching the earlier scheduled job limits.
const (
	maxNameLength     = 120
	maxPromptLength   = 4096
	maxModelLength    = 120
	maxCommandLength  = 2048
	maxCronLength     = 120
	maxTimezoneLength = 120
	maxTimeoutSeconds = 24 * 60 * 60
)

// definition holds the user-editable fields of an automation with a
// schedule trigger and an agent_run action, the only kinds there are yet.
type definition struct {
	Name     string
	Schedule Schedule
	Agent    AgentRun
}

// definitionOf reads a create request.
func definitionOf(req rpc.AutomationCreateParams) (definition, error) {
	if req.Trigger.Source != TriggerSchedule || req.Trigger.Schedule == nil {
		return definition{}, fmt.Errorf("trigger.source must be %q, with trigger.schedule", TriggerSchedule)
	}
	if req.Action.Kind != ActionAgentRun || req.Action.AgentRun == nil {
		return definition{}, fmt.Errorf("action.kind must be %q, with action.agentRun", ActionAgentRun)
	}
	in, agent := req.Trigger.Schedule, req.Action.AgentRun
	return definition{
		Name: req.Name,
		Schedule: Schedule{
			CronExpression: in.CronExpression, Timezone: in.Timezone, CatchUp: in.CatchUp,
		},
		Agent: AgentRun{
			AgentKind: agent.AgentKind, Prompt: agent.Prompt, Model: agent.Model, Command: agent.Command,
			TimeoutSeconds: agent.TimeoutSeconds,
		},
	}, nil
}

// definitionFrom reads the editable fields of a stored automation.
func definitionFrom(automation Automation) (definition, error) {
	if automation.Trigger.Schedule == nil || automation.Action.AgentRun == nil {
		return definition{}, fmt.Errorf("automation %q has a trigger or action this daemon cannot edit",
			automation.ID)
	}
	return definition{
		Name: automation.Name, Schedule: *automation.Trigger.Schedule, Agent: *automation.Action.AgentRun,
	}, nil
}

// patch applies an update request; nil fields are kept.
func (d definition) patch(req rpc.AutomationUpdateParams) definition {
	setString(&d.Name, req.Name)
	if req.Trigger != nil && req.Trigger.Schedule != nil {
		in := req.Trigger.Schedule
		setString(&d.Schedule.CronExpression, in.CronExpression)
		setString(&d.Schedule.Timezone, in.Timezone)
		setString(&d.Schedule.CatchUp, in.CatchUp)
	}
	if req.Action != nil && req.Action.AgentRun != nil {
		d.Agent = patchAgent(d.Agent, *req.Action.AgentRun)
	}
	return d
}

func patchAgent(agent AgentRun, in rpc.AutomationAgentRunPatch) AgentRun {
	setString(&agent.AgentKind, in.AgentKind)
	setString(&agent.Prompt, in.Prompt)
	if in.Model.Set {
		agent.Model = in.Model.Value
	}
	if in.Command.Set {
		agent.Command = in.Command.Value
	}
	if in.TimeoutSeconds != nil {
		agent.TimeoutSeconds = *in.TimeoutSeconds
	}
	return agent
}

func setString(target *string, value *string) {
	if value != nil {
		*target = *value
	}
}

// normalize trims the definition, applies defaults and validates it.
func (d definition) normalize() (definition, error) {
	d.Name = strings.TrimSpace(d.Name)
	d.Schedule.CronExpression = strings.TrimSpace(d.Schedule.CronExpression)
	d.Schedule.Timezone = strings.TrimSpace(d.Schedule.Timezone)
	d.Agent.Prompt = strings.TrimSpace(d.Agent.Prompt)
	d.Agent.Model, d.Agent.Command = trimOptional(d.Agent.Model), trimOptional(d.Agent.Command)
	if d.Schedule.Timezone == "" {
		d.Schedule.Timezone = "UTC"
	}
	if d.Schedule.CatchUp == "" {
		d.Schedule.CatchUp = schedule.CatchUpNone
	}
	if d.Agent.AgentKind == "" {
		d.Agent.AgentKind = DefaultAgentKind
	}
	if d.Agent.TimeoutSeconds == 0 {
		d.Agent.TimeoutSeconds = int(agentaction.DefaultTimeout / time.Second)
	}
	return d, d.validate()
}

func (d definition) validate() error {
	for _, field := range []struct {
		label string
		value string
		max   int
	}{
		{"name", d.Name, maxNameLength},
		{"prompt", d.Agent.Prompt, maxPromptLength},
		{"cronExpression", d.Schedule.CronExpression, maxCronLength},
		{"timezone", d.Schedule.Timezone, maxTimezoneLength},
	} {
		if field.value == "" || len([]rune(field.value)) > field.max {
			return fmt.Errorf("%s must be 1-%d characters", field.label, field.max)
		}
	}
	if err := d.validateAgent(); err != nil {
		return err
	}
	if d.Schedule.CatchUp != schedule.CatchUpNone && d.Schedule.CatchUp != schedule.CatchUpLatest {
		return fmt.Errorf("catchUp must be %q or %q", schedule.CatchUpNone, schedule.CatchUpLatest)
	}
	_, err := schedule.NextRunAt(d.Schedule.CronExpression, d.Schedule.Timezone, time.Now())
	return err
}

func (d definition) validateAgent() error {
	if err := validateOptional("model", d.Agent.Model, maxModelLength); err != nil {
		return err
	}
	if err := validateOptional("command", d.Agent.Command, maxCommandLength); err != nil {
		return err
	}
	if d.Agent.AgentKind != agentkind.Yishan && !slices.Contains(agentkind.All, d.Agent.AgentKind) {
		return fmt.Errorf("unsupported agent kind %q", d.Agent.AgentKind)
	}
	if d.Agent.TimeoutSeconds < 1 || d.Agent.TimeoutSeconds > maxTimeoutSeconds {
		return fmt.Errorf("timeoutSeconds must be 1-%d", maxTimeoutSeconds)
	}
	return nil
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
