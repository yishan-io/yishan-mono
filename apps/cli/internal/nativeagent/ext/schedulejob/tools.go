package schedulejob

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/MichaelKinsy/PiG/coding/extension"

	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/scheduledjob"
)

// defaultRunLimit is how many runs scheduled_job_runs reads when not told.
const defaultRunLimit = 5

type tools struct {
	backend Backend
	// projectID is the session's project, or its folder's workspace id: the
	// default of every projectId.
	projectID string
	// timezone is the zone of a job created without one.
	timezone func() string
}

type listInput struct {
	ProjectID string `json:"projectId"`
}

type createInput struct {
	ProjectID      string  `json:"projectId"`
	Name           string  `json:"name"`
	Prompt         string  `json:"prompt"`
	CronExpression string  `json:"cronExpression"`
	Timezone       string  `json:"timezone"`
	Model          *string `json:"model"`
	TimeoutSeconds int     `json:"timeoutSeconds"`
}

// updateInput is the update method's params, with the job's status beside
// them.
type updateInput struct {
	rpc.ScheduledJobUpdateParams
	Status string `json:"status"`
}

type runsInput struct {
	JobID string `json:"jobId"`
	Limit int    `json:"limit"`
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
	jobs, err := t.backend.List(ctx, rpc.ScheduledJobListParams{ProjectID: projectID})
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	return jsonResult(map[string]any{"jobs": jobs}, map[string]any{"count": len(jobs)})
}

func (t tools) runCreate(ctx context.Context, raw json.RawMessage) (extension.AgentToolResult, error) {
	in, err := decode[createInput](raw)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	projectID, err := t.project(in.ProjectID)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	if in.Timezone == "" {
		in.Timezone = t.timezone()
	}
	job, err := t.backend.Create(ctx, rpc.ScheduledJobCreateParams{
		ProjectID: projectID, Name: in.Name, Prompt: in.Prompt, Model: in.Model,
		CronExpression: in.CronExpression, Timezone: in.Timezone, TimeoutSeconds: in.TimeoutSeconds,
	})
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	return jobResult(job)
}

func (t tools) runUpdate(ctx context.Context, raw json.RawMessage) (extension.AgentToolResult, error) {
	in, err := decode[updateInput](raw)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	if in.JobID == "" {
		return extension.AgentToolResult{}, errors.New("jobId is required; use scheduled_job_list to find it")
	}
	setStatus, err := statusChange(in.Status)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	if !changesDefinition(in.ScheduledJobUpdateParams) && setStatus == nil {
		return extension.AgentToolResult{}, errors.New("nothing to change; pass the fields to change or a status")
	}
	var job scheduledjob.Job
	if changesDefinition(in.ScheduledJobUpdateParams) {
		if job, err = t.backend.Update(ctx, in.ScheduledJobUpdateParams); err != nil {
			return extension.AgentToolResult{}, err
		}
	}
	if setStatus != nil {
		if job, err = setStatus(t.backend, ctx, rpc.ScheduledJobRefParams{JobID: in.JobID}); err != nil {
			return extension.AgentToolResult{}, err
		}
	}
	return jobResult(job)
}

// statusChange is the backend method that moves a job to status; nil keeps
// the status.
func statusChange(
	status string,
) (func(Backend, context.Context, rpc.ScheduledJobRefParams) (scheduledjob.Job, error), error) {
	switch status {
	case "":
		return nil, nil
	case scheduledjob.StatusActive:
		return Backend.Resume, nil
	case scheduledjob.StatusPaused:
		return Backend.Pause, nil
	}
	return nil, fmt.Errorf("status must be %s or %s", scheduledjob.StatusActive, scheduledjob.StatusPaused)
}

func changesDefinition(p rpc.ScheduledJobUpdateParams) bool {
	return p.Name != nil || p.AgentKind != nil || p.Prompt != nil || p.Model.Set || p.Command.Set ||
		p.CronExpression != nil || p.Timezone != nil || p.TimeoutSeconds != nil
}

func (t tools) runDelete(ctx context.Context, raw json.RawMessage) (extension.AgentToolResult, error) {
	ref, err := decodeRef(raw)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	job, err := t.backend.Get(ctx, ref)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	if _, err := t.backend.Delete(ctx, ref); err != nil {
		return extension.AgentToolResult{}, err
	}
	text := fmt.Sprintf("Deleted scheduled job %q (%s).", job.Name, job.ID)
	return textResult(text, map[string]any{"jobId": job.ID, "jobName": job.Name}), nil
}

func (t tools) runRun(ctx context.Context, raw json.RawMessage) (extension.AgentToolResult, error) {
	ref, err := decodeRef(raw)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	job, err := t.backend.Get(ctx, ref)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	started, err := t.backend.RunNow(ctx, ref)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	text := fmt.Sprintf("Started run %s of scheduled job %q in the background. Read its outcome later with "+
		"scheduled_job_runs.", started.Run.ID, job.Name)
	return textResult(text, map[string]any{"jobId": job.ID, "jobName": job.Name, "runId": started.Run.ID}), nil
}

func (t tools) runRuns(ctx context.Context, raw json.RawMessage) (extension.AgentToolResult, error) {
	in, err := decode[runsInput](raw)
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	if in.JobID == "" {
		return extension.AgentToolResult{}, errors.New("jobId is required; use scheduled_job_list to find it")
	}
	if in.Limit <= 0 {
		in.Limit = defaultRunLimit
	}
	job, err := t.backend.Get(ctx, rpc.ScheduledJobRefParams{JobID: in.JobID})
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	runs, err := t.backend.ListRuns(ctx, rpc.ScheduledJobListRunsParams{JobID: in.JobID, Limit: in.Limit})
	if err != nil {
		return extension.AgentToolResult{}, err
	}
	details := map[string]any{"jobId": job.ID, "jobName": job.Name, "count": len(runs)}
	if len(runs) > 0 {
		details["latestStatus"] = runs[0].Status
	}
	return jsonResult(map[string]any{"job": job.Name, "runs": runs}, details)
}

func decodeRef(raw json.RawMessage) (rpc.ScheduledJobRefParams, error) {
	ref, err := decode[rpc.ScheduledJobRefParams](raw)
	if err == nil && ref.JobID == "" {
		err = errors.New("jobId is required; use scheduled_job_list to find it")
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

func jobResult(job scheduledjob.Job) (extension.AgentToolResult, error) {
	return jsonResult(map[string]any{"job": job}, map[string]any{
		"jobId": job.ID, "jobName": job.Name, "status": job.Status,
		"cronExpression": job.CronExpression, "timezone": job.Timezone, "nextRunAt": job.NextRunAt,
	})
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
