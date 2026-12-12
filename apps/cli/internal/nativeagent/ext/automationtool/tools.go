package automationtool

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/MichaelKinsy/PiG/coding/extension"

	"yishan/apps/cli/internal/automation"
	"yishan/apps/cli/internal/rpc"
)

// defaultRunLimit is how many runs automation_runs reads when not told.
const defaultRunLimit = 5

const missingID = "automationId is required; use automation_list to find it"

type tools struct {
	backend Backend
	// projectID is the session's project: the default of every projectId.
	projectID string
	// timezone is the zone of a schedule created without one.
	timezone func() string
}

type listInput struct {
	ProjectID string `json:"projectId"`
}

// updateInput is the update method's params, with the status beside them.
type updateInput struct {
	rpc.AutomationUpdateParams
	Status string `json:"status"`
}

type runInput struct {
	AutomationID string `json:"automationId"`
	EventID      string `json:"eventId"`
}

func (t tools) project(projectID string) (string, error) {
	if projectID == "" {
		projectID = t.projectID
	}
	if projectID == "" {
		return "", errors.New("this session has no project; pass projectId")
	}
	return projectID, nil
}

func (t tools) runList(ctx context.Context, raw json.RawMessage) (extension.AgentToolResult, error) {
	in, err := decode[listInput](raw)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	projectID, err := t.project(in.ProjectID)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	automations, err := t.backend.List(ctx, rpc.AutomationListParams{ProjectID: projectID})
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	return jsonResult(map[string]any{"automations": automations}, map[string]any{"count": len(automations)})
}

func (t tools) runCreate(ctx context.Context, raw json.RawMessage) (extension.AgentToolResult, error) {
	in, err := decode[rpc.AutomationCreateParams](raw)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	if in.ProjectID, err = t.project(in.ProjectID); err != nil {
		return extension.AgentToolResult{}, err
	}
	in.NodeID = ""
	if err := t.completeTrigger(&in.Trigger); err != nil {
		return extension.AgentToolResult{}, err
	}
	if err := completeAction(&in.Action); err != nil {
		return extension.AgentToolResult{}, err
	}
	created, err := t.backend.Create(ctx, in)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	return automationResult(created)
}

// completeTrigger names the source of a schedule, which a call may leave out,
// and gives the schedule this machine's time zone.
func (t tools) completeTrigger(trigger *rpc.AutomationTriggerInput) error {
	if trigger.Source == "" && trigger.Schedule != nil {
		trigger.Source = automation.TriggerSchedule
	}
	if trigger.Source == "" {
		return errors.New("pass trigger.schedule, or trigger.source with its type and filters")
	}
	if trigger.Schedule != nil && trigger.Schedule.Timezone == "" {
		trigger.Schedule.Timezone = t.timezone()
	}
	return nil
}

// completeAction names the kind of the action by its settings.
func completeAction(action *rpc.AutomationActionInput) error {
	if (action.AgentRun == nil) == (action.Delegate == nil) {
		return errors.New("pass either action.agentRun or action.delegate")
	}
	action.Kind = automation.ActionDelegate
	if action.AgentRun != nil {
		action.Kind = automation.ActionAgentRun
		// Runs use the Yishan agent and never a shell command an agent wrote.
		action.AgentRun.AgentKind, action.AgentRun.Command = "", nil
	}
	return nil
}

func (t tools) runUpdate(ctx context.Context, raw json.RawMessage) (extension.AgentToolResult, error) {
	in, err := decode[updateInput](raw)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	if in.AutomationID == "" {
		return extension.AgentToolResult{}, errors.New(missingID)
	}
	if in.Status != "" && in.Status != automation.StatusActive && in.Status != automation.StatusPaused {
		return extension.AgentToolResult{}, fmt.Errorf("status must be %s or %s",
			automation.StatusActive, automation.StatusPaused)
	}
	in.NodeID = nil
	if in.Action != nil {
		in.Action.Kind = nil
	}
	if agent := agentPatch(in.AutomationUpdateParams); agent != nil {
		agent.AgentKind, agent.Command = nil, rpc.OptionalNullable{}
	}
	changes := changesDefinition(in.AutomationUpdateParams)
	if !changes && in.Status == "" {
		return extension.AgentToolResult{}, errors.New("nothing to change; pass the fields to change or a status")
	}
	var updated automation.Automation
	if changes {
		if updated, err = t.backend.Update(ctx, in.AutomationUpdateParams); err != nil {
			return extension.AgentToolResult{}, err
		}
	}
	if in.Status != "" {
		if updated, err = t.backend.SetStatus(ctx, rpc.AutomationSetStatusParams{
			AutomationID: in.AutomationID, Status: in.Status,
		}); err != nil {
			return extension.AgentToolResult{}, err
		}
	}
	return automationResult(updated)
}

func agentPatch(p rpc.AutomationUpdateParams) *rpc.AutomationAgentRunPatch {
	if p.Action == nil {
		return nil
	}
	return p.Action.AgentRun
}

func changesDefinition(p rpc.AutomationUpdateParams) bool {
	if p.Name != nil {
		return true
	}
	if (p.Trigger != nil && p.Trigger.Filters != nil) || (p.Action != nil && p.Action.Delegate != nil) {
		return true
	}
	if p.Trigger != nil && p.Trigger.Schedule != nil {
		s := p.Trigger.Schedule
		if s.CronExpression != nil || s.Timezone != nil || s.CatchUp != nil {
			return true
		}
	}
	agent := agentPatch(p)
	return agent != nil && (agent.Prompt != nil || agent.Model.Set || agent.TimeoutSeconds != nil)
}

func (t tools) runDelete(ctx context.Context, raw json.RawMessage) (extension.AgentToolResult, error) {
	ref, err := decodeRef(raw)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	found, err := t.backend.Get(ctx, ref)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	if _, err := t.backend.Delete(ctx, ref); err != nil {
		return extension.AgentToolResult{}, err
	}
	text := fmt.Sprintf("Deleted automation %q (%s).", found.Name, found.ID)
	return textResult(text, map[string]any{"automationId": found.ID, "automationName": found.Name}), nil
}

func (t tools) runRun(ctx context.Context, raw json.RawMessage) (extension.AgentToolResult, error) {
	in, err := decode[runInput](raw)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	if in.AutomationID == "" {
		return extension.AgentToolResult{}, errors.New(missingID)
	}
	found, err := t.backend.Get(ctx, rpc.AutomationRefParams{AutomationID: in.AutomationID})
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	var started automation.RunNowResult
	if in.EventID != "" {
		started, err = t.backend.Test(ctx, rpc.AutomationTestParams{AutomationID: found.ID, EventID: in.EventID})
	} else {
		started, err = t.backend.RunNow(ctx, rpc.AutomationRefParams{AutomationID: found.ID})
	}
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	text := fmt.Sprintf("Started run %s of automation %q in the background. Read its outcome later with "+
		"automation_runs.", started.Run.ID, found.Name)
	return textResult(text, map[string]any{
		"automationId": found.ID, "automationName": found.Name, "runId": started.Run.ID,
	}), nil
}

func (t tools) runRuns(ctx context.Context, raw json.RawMessage) (extension.AgentToolResult, error) {
	in, err := decode[rpc.AutomationListRunsParams](raw)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	if in.AutomationID == "" {
		return extension.AgentToolResult{}, errors.New(missingID)
	}
	if in.Limit <= 0 {
		in.Limit = defaultRunLimit
	}
	found, err := t.backend.Get(ctx, rpc.AutomationRefParams{AutomationID: in.AutomationID})
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	runs, err := t.backend.ListRuns(ctx, in)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	details := map[string]any{"automationId": found.ID, "automationName": found.Name, "count": len(runs)}
	if len(runs) > 0 {
		details["latestStatus"] = runs[0].Status
	}
	return jsonResult(map[string]any{"automation": found.Name, "runs": runs}, details)
}

func decodeRef(raw json.RawMessage) (rpc.AutomationRefParams, error) {
	ref, err := decode[rpc.AutomationRefParams](raw)
	if err == nil && ref.AutomationID == "" {
		err = errors.New(missingID)
	}
	return ref, err
}

func decode[T any](raw json.RawMessage) (T, error) {
	var in T
	if err := json.Unmarshal(raw, &in); err != nil {
		return in, fmt.Errorf("decode params: %w", err)
	}
	return in, nil
}

func automationResult(found automation.Automation) (extension.AgentToolResult, error) {
	details := map[string]any{
		"automationId": found.ID, "automationName": found.Name, "status": found.Status,
		"trigger": found.Trigger.Source, "triggerType": found.Trigger.Type,
	}
	if schedule := found.Trigger.Schedule; schedule != nil {
		details["cronExpression"], details["timezone"] = schedule.CronExpression, schedule.Timezone
	}
	if found.NextFireAt != nil {
		details["nextFireAt"] = *found.NextFireAt
	}
	return jsonResult(map[string]any{"automation": found}, details)
}

func jsonResult(body any, details map[string]any) (extension.AgentToolResult, error) {
	encoded, err := json.MarshalIndent(body, "", "  ")
	if err != nil {
		return extension.AgentToolResult{}, fmt.Errorf("encode result: %w", err)
	}
	return textResult(string(encoded), details), nil
}

func textResult(text string, details map[string]any) extension.AgentToolResult {
	return extension.AgentToolResult{
		Content: []ai.ToolResultMessageContent{ai.TextContent{Text: text}},
		Details: details,
	}
}
