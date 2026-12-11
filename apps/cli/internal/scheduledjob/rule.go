package scheduledjob

import (
	"encoding/json"
	"fmt"

	"yishan/apps/cli/internal/eventhub"
	"yishan/apps/cli/internal/eventhub/agentaction"
	"yishan/apps/cli/internal/eventhub/schedule"
)

// A job is a rule triggered by the schedule whose action runs an agent; its
// next run is the rule's schedule cursor.

// newRule builds the rule of a new job. New jobs skip missed occurrences,
// as scheduled jobs always did.
func newRule(job Job) (eventhub.Rule, error) {
	rule := eventhub.Rule{
		ID: job.ID, ProjectID: job.ProjectID, NodeID: job.NodeID,
		TriggerSource: eventhub.SourceSchedule, TriggerType: eventhub.TypeScheduleDue,
		TriggerConfig: json.RawMessage(`{"catchUp":"` + schedule.CatchUpNone + `"}`),
		ActionKind:    agentaction.Kind, CreatedAt: job.CreatedAt,
	}
	return applyJob(rule, job)
}

// applyJob writes the user-editable fields of job into rule, keeping the
// rule's other trigger settings.
func applyJob(rule eventhub.Rule, job Job) (eventhub.Rule, error) {
	trigger, err := schedule.ParseConfig(rule.TriggerConfig)
	if err != nil {
		return eventhub.Rule{}, err
	}
	trigger.Cron, trigger.Timezone = job.CronExpression, job.Timezone
	action := agentaction.Config{
		AgentKind: job.AgentKind, Prompt: job.Prompt, Model: job.Model, Command: job.Command,
		TimeoutSeconds: job.TimeoutSeconds,
	}
	if rule.TriggerConfig, err = json.Marshal(trigger); err != nil {
		return eventhub.Rule{}, fmt.Errorf("encode schedule config: %w", err)
	}
	if rule.ActionConfig, err = json.Marshal(action); err != nil {
		return eventhub.Rule{}, fmt.Errorf("encode agent config: %w", err)
	}
	rule.Name, rule.Status, rule.UpdatedAt = job.Name, job.Status, job.UpdatedAt
	return rule, nil
}

// jobOf reads a job from a schedule rule and its state.
func jobOf(state eventhub.RuleState) (Job, error) {
	rule := state.Rule
	trigger, err := schedule.ParseConfig(rule.TriggerConfig)
	if err != nil {
		return Job{}, fmt.Errorf("scheduled job %q: %w", rule.ID, err)
	}
	var action agentaction.Config
	if err := json.Unmarshal(rule.ActionConfig, &action); err != nil {
		return Job{}, fmt.Errorf("read agent config of scheduled job %q: %w", rule.ID, err)
	}
	job := Job{
		ID: rule.ID, ProjectID: rule.ProjectID, NodeID: rule.NodeID, Name: rule.Name,
		AgentKind: action.AgentKind, Prompt: action.Prompt, Model: action.Model, Command: action.Command,
		CronExpression: trigger.Cron, Timezone: trigger.Timezone, TimeoutSeconds: action.TimeoutSeconds,
		Status: rule.Status, LastScheduledFor: state.LastFiredAt, CreatedAt: rule.CreatedAt, UpdatedAt: rule.UpdatedAt,
	}
	if state.Cursor != nil {
		job.NextRunAt = *state.Cursor
	}
	if last := state.LastRun; last != nil {
		status := lastRunStatus(last.Status)
		job.LastRunAt, job.LastRunStatus = last.FinishedAt, &status
		job.LastErrorCode, job.LastErrorMessage = last.ErrorCode, last.ErrorMessage
	}
	return job, nil
}

// lastRunStatus maps a run status to the job's lastRunStatus, which only
// reports succeeded or failed.
func lastRunStatus(status string) string {
	if status == RunSucceeded {
		return RunSucceeded
	}
	return RunFailed
}

// runOf reads a job run from a hub run.
func runOf(run eventhub.Run) Run {
	return Run{
		ID: run.ID, JobID: run.RuleID, ProjectID: run.ProjectID, NodeID: run.NodeID,
		ScheduledFor: run.OccurredAt, Trigger: run.Source, StartedAt: run.StartedAt, FinishedAt: run.FinishedAt,
		Status: run.Status, ResponseBody: run.ResponseBody, ErrorCode: run.ErrorCode, ErrorMessage: run.ErrorMessage,
		ErrorDetails: run.ErrorDetails, SessionID: run.SessionID, AgentKind: run.AgentKind, CreatedAt: run.CreatedAt,
	}
}
