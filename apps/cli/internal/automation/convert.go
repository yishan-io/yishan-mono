package automation

import (
	"encoding/json"
	"fmt"

	"yishan/apps/cli/internal/automation/actions/delegation"
	"yishan/apps/cli/internal/automation/actions/runagent"
	"yishan/apps/cli/internal/automation/sources/github"
	"yishan/apps/cli/internal/automation/sources/schedule"
	"yishan/apps/cli/internal/automation/sources/webhook"
	"yishan/apps/cli/internal/eventhub"
	"yishan/apps/cli/internal/rpc"
)

// replayOfField is the payload field a test event names its original in.
const replayOfField = "replayOf"

// newRule builds the rule of a new automation.
func newRule(base eventhub.Rule, d definition) (eventhub.Rule, error) {
	return applyDefinition(base, d)
}

// applyDefinition writes d into rule's name, trigger and action.
func applyDefinition(rule eventhub.Rule, d definition) (eventhub.Rule, error) {
	var err error
	rule.Name = d.Name
	rule.TriggerSource, rule.TriggerType = d.Trigger.Source, d.Trigger.Type
	rule.TriggerConfig, rule.Filters = json.RawMessage(`{}`), json.RawMessage(`{}`)
	if in := d.Trigger.Schedule; in != nil {
		trigger := schedule.Config{Cron: in.CronExpression, Timezone: in.Timezone, CatchUp: in.CatchUp}
		if rule.TriggerConfig, err = json.Marshal(trigger); err != nil {
			return eventhub.Rule{}, fmt.Errorf("encode schedule config: %w", err)
		}
	}
	if in := d.Trigger.Filters; in != nil {
		if rule.Filters, err = json.Marshal(storedFilters(d.Trigger.Source, *in)); err != nil {
			return eventhub.Rule{}, fmt.Errorf("encode trigger filters: %w", err)
		}
	}
	rule.ActionKind = d.Action.Kind
	if rule.ActionConfig, err = json.Marshal(actionConfig(d.Action)); err != nil {
		return eventhub.Rule{}, fmt.Errorf("encode %s config: %w", d.Action.Kind, err)
	}
	return rule, nil
}

// storedFilters are the filters of a source as its rules store them.
func storedFilters(source string, in rpc.AutomationTriggerFilters) any {
	if source == github.Source {
		return github.Filters{Repos: in.Repos, Labels: in.Labels, Branches: in.Branches, Senders: in.Senders}
	}
	return webhook.Filters{HookIDs: in.HookIDs, EventTypes: in.EventTypes}
}

// actionConfig is the stored config of an action's kind.
func actionConfig(action Action) any {
	switch {
	case action.AgentRun != nil:
		agent := action.AgentRun
		return runagent.Config{
			AgentKind: agent.AgentKind, Prompt: agent.Prompt, Model: agent.Model, Command: agent.Command,
			TimeoutSeconds: agent.TimeoutSeconds,
		}
	case action.Delegate != nil:
		in := action.Delegate
		return delegation.Config{AgentKind: in.AgentKind, Prompt: in.Prompt, Model: in.Model,
			SourceBranch: in.SourceBranch}
	}
	return struct{}{}
}

// automationOf reads an automation from a hub rule and its state. Settings
// of trigger or action kinds this daemon does not know are left out.
func automationOf(state eventhub.RuleState) (Automation, error) {
	rule := state.Rule
	automation := Automation{
		ID: rule.ID, ProjectID: rule.ProjectID, NodeID: rule.NodeID, Name: rule.Name, Status: rule.Status,
		Trigger:    Trigger{Source: rule.TriggerSource, Type: rule.TriggerType},
		Action:     Action{Kind: rule.ActionKind},
		NextFireAt: state.Cursor, LastFiredAt: state.LastFiredAt, CreatedAt: rule.CreatedAt, UpdatedAt: rule.UpdatedAt,
	}
	var err error
	if automation.Trigger, err = triggerOf(rule); err != nil {
		return Automation{}, fmt.Errorf("automation %q: %w", rule.ID, err)
	}
	if automation.Action, err = actionOf(rule); err != nil {
		return Automation{}, fmt.Errorf("read the action of automation %q: %w", rule.ID, err)
	}
	if last := state.LastRun; last != nil {
		automation.LastRun = &LastRun{Status: lastRunStatus(last.Status), FinishedAt: last.FinishedAt,
			ErrorCode: last.ErrorCode, ErrorMessage: last.ErrorMessage}
	}
	return automation, nil
}

func triggerOf(rule eventhub.Rule) (Trigger, error) {
	trigger := Trigger{Source: rule.TriggerSource, Type: rule.TriggerType}
	switch rule.TriggerSource {
	case eventhub.SourceSchedule:
		config, err := schedule.ParseConfig(rule.TriggerConfig)
		if err != nil {
			return Trigger{}, err
		}
		trigger.Schedule = &Schedule{CronExpression: config.Cron, Timezone: config.Timezone,
			CatchUp: catchUpOf(config.CatchUp)}
	case webhook.Source:
		filters, err := webhook.ParseFilters(rule.Filters)
		if err != nil {
			return Trigger{}, err
		}
		trigger.Filters = &rpc.AutomationTriggerFilters{HookIDs: filters.HookIDs, EventTypes: filters.EventTypes}
	case github.Source:
		filters, err := github.ParseFilters(rule.Filters)
		if err != nil {
			return Trigger{}, err
		}
		trigger.Filters = &rpc.AutomationTriggerFilters{
			Repos: filters.Repos, Labels: filters.Labels, Branches: filters.Branches, Senders: filters.Senders,
		}
	}
	return trigger, nil
}

func actionOf(rule eventhub.Rule) (Action, error) {
	action := Action{Kind: rule.ActionKind}
	var err error
	switch rule.ActionKind {
	case ActionAgentRun:
		var config runagent.Config
		err = json.Unmarshal(rule.ActionConfig, &config)
		action.AgentRun = &AgentRun{AgentKind: config.AgentKind, Prompt: config.Prompt,
			Model: config.Model, Command: config.Command, TimeoutSeconds: config.TimeoutSeconds}
	case ActionDelegate:
		var config delegation.Config
		err = json.Unmarshal(rule.ActionConfig, &config)
		action.Delegate = &rpc.AutomationDelegate{AgentKind: config.AgentKind, Prompt: config.Prompt,
			Model: config.Model, SourceBranch: config.SourceBranch}
	}
	return action, err
}

func catchUpOf(value string) string {
	if value == "" {
		return schedule.CatchUpNone
	}
	return value
}

// lastRunStatus maps a finished run's status to succeeded or failed.
func lastRunStatus(status string) string {
	if status == RunSucceeded {
		return RunSucceeded
	}
	return RunFailed
}

// runOf reads a run from a hub run.
func runOf(run eventhub.Run) Run {
	return Run{
		ID: run.ID, AutomationID: run.RuleID, ProjectID: run.ProjectID, NodeID: run.NodeID, Status: run.Status,
		SkipReason: run.SkipReason, Prompt: run.Prompt, StartedAt: run.StartedAt, FinishedAt: run.FinishedAt,
		ResponseBody: run.ResponseBody, ErrorCode: run.ErrorCode, ErrorMessage: run.ErrorMessage,
		ErrorDetails: run.ErrorDetails, SessionID: run.SessionID, WorkspaceID: run.WorkspaceID,
		AgentKind: run.AgentKind, CreatedAt: run.CreatedAt,
		Event: eventOf(eventhub.Event{
			ID: run.EventID, Source: run.Source, Type: run.EventType, Subject: run.Subject,
			OccurredAt: run.OccurredAt, Payload: run.Payload,
		}),
	}
}

// eventOf reads an event as clients see it.
func eventOf(event eventhub.Event) Event {
	result := Event{
		ID: event.ID, Source: event.Source, Type: event.Type, Subject: event.Subject,
		OccurredAt: event.OccurredAt, Payload: event.Payload,
	}
	if len(result.Payload) == 0 {
		result.Payload = json.RawMessage(`{}`)
	}
	if event.Source == eventhub.SourceTest {
		var fields map[string]json.RawMessage
		var original string
		if json.Unmarshal(event.Payload, &fields) == nil && json.Unmarshal(fields[replayOfField], &original) == nil {
			result.ReplayOf = &original
		}
	}
	return result
}

// replayPayload is payload with the original event's id added, so a test
// run names what it replayed.
func replayPayload(payload json.RawMessage, originalID string) (json.RawMessage, error) {
	var fields map[string]json.RawMessage
	if len(payload) == 0 || json.Unmarshal(payload, &fields) != nil || fields == nil {
		fields = map[string]json.RawMessage{} // a payload that is not an object is replaced
	}
	encoded, err := json.Marshal(originalID)
	if err != nil {
		return nil, fmt.Errorf("encode replayed event id: %w", err)
	}
	fields[replayOfField] = encoded
	result, err := json.Marshal(fields)
	if err != nil {
		return nil, fmt.Errorf("encode replay payload: %w", err)
	}
	return result, nil
}
