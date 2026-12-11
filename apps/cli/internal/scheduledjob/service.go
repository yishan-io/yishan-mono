// Package scheduledjob is the Node application service for the scheduledJob.*
// RPC namespace. A scheduled job is a rule of the local event hub: its
// trigger is the schedule source and its action runs an agent in the
// project's primary checkout on this node. This package maps the hub's
// rules and runs to the wire shape the desktop, CLI and MCP tools use.
package scheduledjob

import (
	"context"
	"errors"
	"fmt"
	"time"

	"yishan/apps/cli/internal/eventhub"
	"yishan/apps/cli/internal/eventhub/schedule"
	"yishan/apps/cli/internal/rpc"

	"github.com/google/uuid"
)

// Store persists the hub rules and runs behind scheduled jobs.
type Store interface {
	CreateRule(ctx context.Context, rule eventhub.Rule, cursor string) error
	RuleState(ctx context.Context, ruleID string) (eventhub.RuleState, error)
	ListRuleStates(ctx context.Context, source, projectID string) ([]eventhub.RuleState, error)
	SaveRule(ctx context.Context, rule eventhub.Rule, cursor string) error
	DeleteRule(ctx context.Context, ruleID string) error
	ListRuns(ctx context.Context, ruleID string, limit int) ([]eventhub.Run, error)
}

// IngestFunc sends an event to the hub, which records and starts its runs.
type IngestFunc func(ctx context.Context, event eventhub.Event) ([]eventhub.Run, error)

// Job changes a Changed callback reports.
const (
	ChangeCreated = "created"
	ChangeUpdated = "updated"
	ChangeDeleted = "deleted"
	// ChangeRun is a run of the job that was created, started or finished.
	ChangeRun = "run"
)

// Deps are the explicit dependencies of the scheduled job service.
type Deps struct {
	Store         Store
	ProjectExists func(ctx context.Context, projectID string) (bool, error)
	// NodeID identifies this daemon; jobs only run on their own node.
	NodeID string
	// Ingest sends manual runs to the event hub; nil when the hub is not
	// running.
	Ingest IngestFunc
	// ScheduleChanged tells the schedule source to re-read the active jobs.
	ScheduleChanged func()
	// Changed reports a change to a job, whoever made it, so views of it can
	// refresh. Changes to its runs come from the hub. Optional.
	Changed func(jobID, change string)
	Now     func() time.Time
}

// Service implements the scheduledJob.* RPC namespace.
type Service struct {
	deps Deps
}

// NewService builds the scheduled job service.
func NewService(deps Deps) *Service {
	if deps.Now == nil {
		deps.Now = time.Now
	}
	return &Service{deps: deps}
}

func (s *Service) now() time.Time {
	return s.deps.Now().UTC()
}

func (s *Service) scheduleChanged() {
	if s.deps.ScheduleChanged != nil {
		s.deps.ScheduleChanged()
	}
}

func (s *Service) changed(jobID, change string) {
	if s.deps.Changed != nil {
		s.deps.Changed(jobID, change)
	}
}

// List returns the jobs, optionally for one project.
func (s *Service) List(ctx context.Context, req rpc.ScheduledJobListParams) ([]Job, error) {
	states, err := s.deps.Store.ListRuleStates(ctx, eventhub.SourceSchedule, req.ProjectID)
	if err != nil {
		return nil, err
	}
	jobs := make([]Job, 0, len(states))
	for _, state := range states {
		job, err := jobOf(state)
		if err != nil {
			return nil, err
		}
		jobs = append(jobs, job)
	}
	return jobs, nil
}

// Get returns one job.
func (s *Service) Get(ctx context.Context, req rpc.ScheduledJobRefParams) (Job, error) {
	job, _, err := s.storedJob(ctx, req.JobID)
	return job, err
}

// Create adds a job for a project of this node and schedules its first run.
func (s *Service) Create(ctx context.Context, req rpc.ScheduledJobCreateParams) (Job, error) {
	if err := s.requireLocalNode(req.NodeID); err != nil {
		return Job{}, err
	}
	if err := s.requireProject(ctx, req.ProjectID); err != nil {
		return Job{}, err
	}
	definition, err := Definition{Name: req.Name, AgentKind: req.AgentKind, Prompt: req.Prompt, Model: req.Model,
		Command: req.Command, CronExpression: req.CronExpression, Timezone: req.Timezone,
		TimeoutSeconds: req.TimeoutSeconds}.Normalize()
	if err != nil {
		return Job{}, invalidParams(err.Error())
	}
	now := s.now()
	job := Job{
		ID:        uuid.Must(uuid.NewV7()).String(),
		ProjectID: req.ProjectID,
		NodeID:    s.deps.NodeID,
		Status:    StatusActive,
		CreatedAt: eventhub.FormatTime(now),
		UpdatedAt: eventhub.FormatTime(now),
	}
	applyDefinition(&job, definition)
	if err := s.scheduleNext(&job, now); err != nil {
		return Job{}, err
	}
	rule, err := newRule(job)
	if err != nil {
		return Job{}, err
	}
	if err := s.deps.Store.CreateRule(ctx, rule, job.NextRunAt); err != nil {
		return Job{}, err
	}
	s.scheduleChanged()
	s.changed(job.ID, ChangeCreated)
	return job, nil
}

// Update edits a job's definition. The next run is recomputed when the
// schedule changed or the job is active.
func (s *Service) Update(ctx context.Context, req rpc.ScheduledJobUpdateParams) (Job, error) {
	job, rule, err := s.storedJob(ctx, req.JobID)
	if err != nil {
		return Job{}, err
	}
	if req.NodeID != nil {
		if err := s.requireLocalNode(*req.NodeID); err != nil {
			return Job{}, err
		}
	}
	definition, err := mergeDefinition(job, req).Normalize()
	if err != nil {
		return Job{}, invalidParams(err.Error())
	}
	scheduleChanged := definition.CronExpression != job.CronExpression || definition.Timezone != job.Timezone
	applyDefinition(&job, definition)
	if scheduleChanged || job.Status == StatusActive {
		if err := s.scheduleNext(&job, s.now()); err != nil {
			return Job{}, err
		}
	}
	return s.save(ctx, rule, job)
}

// Pause stops a job from being scheduled; manual runs stay possible.
func (s *Service) Pause(ctx context.Context, req rpc.ScheduledJobRefParams) (Job, error) {
	job, rule, err := s.storedJob(ctx, req.JobID)
	if err != nil {
		return Job{}, err
	}
	job.Status = StatusPaused
	return s.save(ctx, rule, job)
}

// Resume reactivates a job from its next future occurrence.
func (s *Service) Resume(ctx context.Context, req rpc.ScheduledJobRefParams) (Job, error) {
	job, rule, err := s.storedJob(ctx, req.JobID)
	if err != nil {
		return Job{}, err
	}
	job.Status = StatusActive
	if err := s.scheduleNext(&job, s.now()); err != nil {
		return Job{}, err
	}
	return s.save(ctx, rule, job)
}

// Delete removes a job and its runs.
func (s *Service) Delete(ctx context.Context, req rpc.ScheduledJobRefParams) (rpc.OKResult, error) {
	job, _, err := s.storedJob(ctx, req.JobID)
	if err != nil {
		return rpc.OKResult{}, err
	}
	if err := s.deps.Store.DeleteRule(ctx, job.ID); err != nil {
		return rpc.OKResult{}, toRPCError(err, job.ID)
	}
	s.scheduleChanged()
	s.changed(job.ID, ChangeDeleted)
	return rpc.OKResult{OK: true}, nil
}

func (s *Service) save(ctx context.Context, rule eventhub.Rule, job Job) (Job, error) {
	job.UpdatedAt = eventhub.FormatTime(s.now())
	rule, err := applyJob(rule, job)
	if err != nil {
		return Job{}, err
	}
	if err := s.deps.Store.SaveRule(ctx, rule, job.NextRunAt); err != nil {
		return Job{}, toRPCError(err, job.ID)
	}
	s.scheduleChanged()
	s.changed(job.ID, ChangeUpdated)
	return job, nil
}

func (s *Service) scheduleNext(job *Job, from time.Time) error {
	next, err := schedule.NextRunAt(job.CronExpression, job.Timezone, from)
	if err != nil {
		return invalidParams(err.Error())
	}
	job.NextRunAt = eventhub.FormatTime(next)
	return nil
}

func applyDefinition(job *Job, definition Definition) {
	job.Name, job.AgentKind, job.Prompt = definition.Name, definition.AgentKind, definition.Prompt
	job.Model, job.Command = definition.Model, definition.Command
	job.CronExpression, job.Timezone = definition.CronExpression, definition.Timezone
	job.TimeoutSeconds = definition.TimeoutSeconds
}

func mergeDefinition(job Job, req rpc.ScheduledJobUpdateParams) Definition {
	definition := Definition{Name: job.Name, AgentKind: job.AgentKind, Prompt: job.Prompt, Model: job.Model,
		Command: job.Command, CronExpression: job.CronExpression, Timezone: job.Timezone,
		TimeoutSeconds: job.TimeoutSeconds}
	for _, field := range []struct {
		value  *string
		target *string
	}{
		{req.Name, &definition.Name}, {req.AgentKind, &definition.AgentKind}, {req.Prompt, &definition.Prompt},
		{req.CronExpression, &definition.CronExpression}, {req.Timezone, &definition.Timezone},
	} {
		if field.value != nil {
			*field.target = *field.value
		}
	}
	if req.Model.Set {
		definition.Model = req.Model.Value
	}
	if req.Command.Set {
		definition.Command = req.Command.Value
	}
	if req.TimeoutSeconds != nil {
		definition.TimeoutSeconds = *req.TimeoutSeconds
	}
	return definition
}

func (s *Service) requireLocalNode(nodeID string) error {
	if nodeID != "" && nodeID != s.deps.NodeID {
		return invalidParams("scheduled jobs run on the machine that owns them; nodeId must be this daemon's node")
	}
	return nil
}

func (s *Service) requireProject(ctx context.Context, projectID string) error {
	if projectID == "" {
		return invalidParams("projectId is required")
	}
	found, err := s.deps.ProjectExists(ctx, projectID)
	if err == nil && !found {
		return rpc.NewError(rpc.CodeNotFound, "project not found: "+projectID)
	}
	return err
}

// storedJob loads a job and the rule it is stored as.
func (s *Service) storedJob(ctx context.Context, jobID string) (Job, eventhub.Rule, error) {
	state, err := s.deps.Store.RuleState(ctx, jobID)
	if err == nil && state.Rule.TriggerSource != eventhub.SourceSchedule {
		err = ErrJobNotFound
	}
	if err != nil {
		return Job{}, eventhub.Rule{}, toRPCError(err, jobID)
	}
	job, err := jobOf(state)
	return job, state.Rule, err
}

func invalidParams(message string) error {
	return rpc.NewError(rpc.CodeInvalidParams, message)
}

func toRPCError(err error, jobID string) error {
	if errors.Is(err, ErrJobNotFound) {
		return rpc.NewError(rpc.CodeNotFound, "scheduled job not found: "+jobID)
	}
	if err != nil {
		return fmt.Errorf("scheduled job %q: %w", jobID, err)
	}
	return nil
}
