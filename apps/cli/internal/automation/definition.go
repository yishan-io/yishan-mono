package automation

import (
	"fmt"
	"slices"
	"strings"
	"time"

	agentkind "yishan/apps/cli/internal/agent/kind"
	"yishan/apps/cli/internal/automation/actions/delegation"
	"yishan/apps/cli/internal/automation/actions/runagent"
	"yishan/apps/cli/internal/automation/sources/schedule"
	"yishan/apps/cli/internal/automation/sources/webhook"
	"yishan/apps/cli/internal/eventhub"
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
	maxBranchLength   = 200
	maxTimeoutSeconds = 24 * 60 * 60
	maxFilterValues   = 20
)

// definition holds the user-editable fields of an automation: its name,
// trigger and action, in the wire shape.
type definition struct {
	Name    string
	Trigger Trigger
	Action  Action
}

// definitionOf reads a create request.
func definitionOf(req rpc.AutomationCreateParams) definition {
	d := definition{
		Name:    req.Name,
		Trigger: Trigger{Source: req.Trigger.Source, Filters: req.Trigger.Filters},
		Action:  Action{Kind: req.Action.Kind, Delegate: req.Action.Delegate},
	}
	if in := req.Trigger.Schedule; in != nil {
		d.Trigger.Schedule = &Schedule{CronExpression: in.CronExpression, Timezone: in.Timezone, CatchUp: in.CatchUp}
	}
	if agent := req.Action.AgentRun; agent != nil {
		d.Action.AgentRun = &AgentRun{
			AgentKind: agent.AgentKind, Prompt: agent.Prompt, Model: agent.Model, Command: agent.Command,
			TimeoutSeconds: agent.TimeoutSeconds,
		}
	}
	return d
}

// definitionFrom reads the editable fields of a stored automation.
func definitionFrom(automation Automation) definition {
	return definition{Name: automation.Name, Trigger: automation.Trigger, Action: automation.Action}
}

// checkPatch refuses the settings of a trigger or an action the automation
// does not have, which would otherwise change nothing without a word.
func (d definition) checkPatch(req rpc.AutomationUpdateParams) error {
	if trigger := req.Trigger; trigger != nil {
		if trigger.Schedule != nil && d.Trigger.Source != TriggerSchedule {
			return fmt.Errorf("the automation has a %q trigger, not a schedule", d.Trigger.Source)
		}
		if trigger.Filters != nil && d.Trigger.Source == TriggerSchedule {
			return fmt.Errorf("a %q trigger has no filters", TriggerSchedule)
		}
	}
	if action := req.Action; action != nil {
		kind := d.Action.Kind
		setString(&kind, action.Kind)
		for settings, sent := range map[string]bool{
			ActionAgentRun: action.AgentRun != nil, ActionDelegate: action.Delegate != nil,
		} {
			if sent && settings != kind {
				return fmt.Errorf("the automation has a %q action; it takes no %q settings", kind, settings)
			}
		}
	}
	return nil
}

// patch applies an update request; nil fields are kept.
func (d definition) patch(req rpc.AutomationUpdateParams) definition {
	setString(&d.Name, req.Name)
	if req.Trigger != nil {
		d.Trigger = patchTrigger(d.Trigger, *req.Trigger)
	}
	if req.Action != nil {
		d.Action = patchAction(d.Action, *req.Action)
	}
	return d
}

func patchTrigger(trigger Trigger, in rpc.AutomationTriggerPatch) Trigger {
	if in.Schedule != nil {
		next := Schedule{}
		if trigger.Schedule != nil {
			next = *trigger.Schedule
		}
		setString(&next.CronExpression, in.Schedule.CronExpression)
		setString(&next.Timezone, in.Schedule.Timezone)
		setString(&next.CatchUp, in.Schedule.CatchUp)
		trigger.Schedule = &next
	}
	if in.Filters != nil {
		trigger.Filters = in.Filters
	}
	return trigger
}

func patchAction(action Action, in rpc.AutomationActionPatch) Action {
	setString(&action.Kind, in.Kind)
	if in.AgentRun != nil {
		next := AgentRun{}
		if action.AgentRun != nil {
			next = *action.AgentRun
		}
		next = patchAgent(next, *in.AgentRun)
		action.AgentRun = &next
	}
	if in.Delegate != nil {
		action.Delegate = in.Delegate
	}
	return action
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

// normalize trims the definition, applies defaults, drops the settings of
// kinds it does not have, and validates it.
func (d definition) normalize() (definition, error) {
	d.Name = strings.TrimSpace(d.Name)
	if err := checkLength("name", d.Name, maxNameLength); err != nil {
		return d, err
	}
	trigger, err := normalizeTrigger(d.Trigger)
	if err != nil {
		return d, err
	}
	action, err := normalizeAction(d.Action)
	if err != nil {
		return d, err
	}
	// An event from outside must not start an unattended agent in the primary
	// checkout, which runs without asking for permissions.
	if trigger.Source != TriggerSchedule && action.Kind == ActionAgentRun {
		return d, fmt.Errorf("a %q trigger cannot use the %q action; use %q", trigger.Source, ActionAgentRun,
			ActionDelegate)
	}
	d.Trigger, d.Action = trigger, action
	return d, nil
}

func normalizeTrigger(trigger Trigger) (Trigger, error) {
	switch trigger.Source {
	case TriggerSchedule:
		if trigger.Schedule == nil {
			return trigger, fmt.Errorf("a %q trigger needs trigger.schedule", TriggerSchedule)
		}
		next, err := normalizeSchedule(*trigger.Schedule)
		return Trigger{Source: TriggerSchedule, Type: eventhub.TypeScheduleDue, Schedule: &next}, err
	case TriggerWebhook:
		filters, err := normalizeHookFilters(trigger.Filters)
		return Trigger{Source: TriggerWebhook, Type: webhook.Type, Filters: filters}, err
	}
	return trigger, fmt.Errorf("trigger.source must be %q or %q", TriggerSchedule, TriggerWebhook)
}

// normalizeHookFilters drops repeated values and requires at least one webhook.
func normalizeHookFilters(in *rpc.AutomationTriggerFilters) (*rpc.AutomationTriggerFilters, error) {
	if in == nil || len(in.HookIDs) == 0 {
		return nil, fmt.Errorf("a %q trigger needs trigger.filters.hookIds", TriggerWebhook)
	}
	ids, err := filterValues("hookIds", in.HookIDs)
	if err != nil {
		return nil, err
	}
	types, err := filterValues("eventTypes", in.EventTypes)
	if err != nil {
		return nil, err
	}
	return &rpc.AutomationTriggerFilters{HookIDs: ids, EventTypes: types}, nil
}

// filterValues trims the values of one filter, drops repeated ones and checks
// their number and length.
func filterValues(name string, in []string) ([]string, error) {
	values := make([]string, 0, len(in))
	for _, value := range in {
		value = strings.TrimSpace(value)
		if value == "" {
			return nil, fmt.Errorf("trigger.filters.%s must not contain an empty value", name)
		}
		if err := checkLength("trigger.filters."+name, value, webhook.MaxEventTypeLength); err != nil {
			return nil, err
		}
		if !slices.Contains(values, value) {
			values = append(values, value)
		}
	}
	if len(values) > maxFilterValues {
		return nil, fmt.Errorf("trigger.filters.%s takes at most %d values", name, maxFilterValues)
	}
	return values, nil
}

func normalizeSchedule(in Schedule) (Schedule, error) {
	in.CronExpression, in.Timezone = strings.TrimSpace(in.CronExpression), strings.TrimSpace(in.Timezone)
	if in.Timezone == "" {
		in.Timezone = "UTC"
	}
	if in.CatchUp == "" {
		in.CatchUp = schedule.CatchUpNone
	}
	if err := checkLength("cronExpression", in.CronExpression, maxCronLength); err != nil {
		return in, err
	}
	if err := checkLength("timezone", in.Timezone, maxTimezoneLength); err != nil {
		return in, err
	}
	if in.CatchUp != schedule.CatchUpNone && in.CatchUp != schedule.CatchUpLatest {
		return in, fmt.Errorf("catchUp must be %q or %q", schedule.CatchUpNone, schedule.CatchUpLatest)
	}
	_, err := schedule.NextRunAt(in.CronExpression, in.Timezone, time.Now())
	return in, err
}

func normalizeAction(action Action) (Action, error) {
	switch action.Kind {
	case ActionAgentRun:
		if action.AgentRun == nil {
			return action, fmt.Errorf("an %q action needs action.agentRun", ActionAgentRun)
		}
		agent, err := normalizeAgent(*action.AgentRun)
		return Action{Kind: ActionAgentRun, AgentRun: &agent}, err
	case ActionDelegate:
		if action.Delegate == nil {
			return action, fmt.Errorf("a %q action needs action.delegate", ActionDelegate)
		}
		delegate, err := normalizeDelegate(*action.Delegate)
		return Action{Kind: ActionDelegate, Delegate: &delegate}, err
	}
	return action, fmt.Errorf("action.kind must be %q or %q", ActionAgentRun, ActionDelegate)
}

func normalizeAgent(agent AgentRun) (AgentRun, error) {
	agent.Prompt = strings.TrimSpace(agent.Prompt)
	agent.Model, agent.Command = trimOptional(agent.Model), trimOptional(agent.Command)
	if agent.AgentKind == "" {
		agent.AgentKind = DefaultAgentKind
	}
	if agent.TimeoutSeconds == 0 {
		agent.TimeoutSeconds = int(runagent.DefaultTimeout / time.Second)
	}
	if err := checkLength("prompt", agent.Prompt, maxPromptLength); err != nil {
		return agent, err
	}
	if err := validateOptional("model", agent.Model, maxModelLength); err != nil {
		return agent, err
	}
	if err := validateOptional("command", agent.Command, maxCommandLength); err != nil {
		return agent, err
	}
	if !supportedAgent(agent.AgentKind) {
		return agent, fmt.Errorf("unsupported agent kind %q", agent.AgentKind)
	}
	if agent.TimeoutSeconds < 1 || agent.TimeoutSeconds > maxTimeoutSeconds {
		return agent, fmt.Errorf("timeoutSeconds must be 1-%d", maxTimeoutSeconds)
	}
	return agent, nil
}

func normalizeDelegate(delegate rpc.AutomationDelegate) (rpc.AutomationDelegate, error) {
	delegate.Prompt, delegate.Model = strings.TrimSpace(delegate.Prompt), trimOptional(delegate.Model)
	delegate.SourceBranch = strings.TrimSpace(delegate.SourceBranch)
	if delegate.AgentKind == "" {
		delegate.AgentKind = DefaultAgentKind
	}
	if delegate.SourceBranch == "" {
		delegate.SourceBranch = delegation.DefaultSourceBranch
	}
	if delegate.AgentKind != agentkind.Yishan && delegate.AgentKind != agentkind.Claude {
		return delegate, fmt.Errorf("a delegated agent must be %q or %q", agentkind.Yishan, agentkind.Claude)
	}
	if err := checkLength("prompt", delegate.Prompt, maxPromptLength); err != nil {
		return delegate, err
	}
	if err := validateOptional("model", delegate.Model, maxModelLength); err != nil {
		return delegate, err
	}
	return delegate, checkLength("sourceBranch", delegate.SourceBranch, maxBranchLength)
}

func supportedAgent(kind string) bool {
	return kind == agentkind.Yishan || slices.Contains(agentkind.All, kind)
}

func checkLength(label, value string, maxLength int) error {
	if value == "" || len([]rune(value)) > maxLength {
		return fmt.Errorf("%s must be 1-%d characters", label, maxLength)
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
