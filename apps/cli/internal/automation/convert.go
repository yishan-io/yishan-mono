package automation

import (
	"encoding/json"
	"fmt"

	"yishan/apps/cli/internal/eventhub"
	"yishan/apps/cli/internal/eventhub/agentaction"
	"yishan/apps/cli/internal/eventhub/schedule"
)

// replayOfField is the payload field a test event names its original in.
const replayOfField = "replayOf"

// newRule builds the rule of a new automation with a schedule trigger and
// an agent_run action.
func newRule(base eventhub.Rule, d definition) (eventhub.Rule, error) {
	base.TriggerSource, base.TriggerType = eventhub.SourceSchedule, eventhub.TypeScheduleDue
	base.ActionKind = agentaction.Kind
	return applyDefinition(base, d)
}

// applyDefinition writes d into rule's name, trigger and action settings.
func applyDefinition(rule eventhub.Rule, d definition) (eventhub.Rule, error) {
	trigger := schedule.Config{Cron: d.Schedule.CronExpression, Timezone: d.Schedule.Timezone,
		CatchUp: d.Schedule.CatchUp}
	action := agentaction.Config{
		AgentKind: d.Agent.AgentKind, Prompt: d.Agent.Prompt, Model: d.Agent.Model, Command: d.Agent.Command,
		TimeoutSeconds: d.Agent.TimeoutSeconds,
	}
	var err error
	if rule.TriggerConfig, err = json.Marshal(trigger); err != nil {
		return eventhub.Rule{}, fmt.Errorf("encode schedule config: %w", err)
	}
	if rule.ActionConfig, err = json.Marshal(action); err != nil {
		return eventhub.Rule{}, fmt.Errorf("encode agent config: %w", err)
	}
	rule.Name = d.Name
	return rule, nil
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
	if rule.TriggerSource == eventhub.SourceSchedule {
		config, err := schedule.ParseConfig(rule.TriggerConfig)
		if err != nil {
			return Automation{}, fmt.Errorf("automation %q: %w", rule.ID, err)
		}
		automation.Trigger.Schedule = &Schedule{CronExpression: config.Cron, Timezone: config.Timezone,
			CatchUp: catchUpOf(config.CatchUp)}
	}
	if rule.ActionKind == agentaction.Kind {
		var config agentaction.Config
		if err := json.Unmarshal(rule.ActionConfig, &config); err != nil {
			return Automation{}, fmt.Errorf("read agent config of automation %q: %w", rule.ID, err)
		}
		automation.Action.AgentRun = &AgentRun{AgentKind: config.AgentKind, Prompt: config.Prompt,
			Model: config.Model, Command: config.Command, TimeoutSeconds: config.TimeoutSeconds}
	}
	if last := state.LastRun; last != nil {
		automation.LastRun = &LastRun{Status: lastRunStatus(last.Status), FinishedAt: last.FinishedAt,
			ErrorCode: last.ErrorCode, ErrorMessage: last.ErrorMessage}
	}
	return automation, nil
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
		ErrorDetails: run.ErrorDetails, SessionID: run.SessionID, AgentKind: run.AgentKind, CreatedAt: run.CreatedAt,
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
