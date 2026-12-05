// Package scheduledjob is the Node application service for the scheduledJob.*
// RPC namespace. Scheduled jobs run on the daemon that owns them: definitions
// and runs live in the local database, the scheduler claims due
// occurrences from it, and runs execute an agent in the project's primary
// checkout on this node.
package scheduledjob

import (
	"context"
	"errors"
	"fmt"
	"time"

	"yishan/apps/cli/internal/rpc"

	"github.com/google/uuid"
)

// NextRunFunc computes a job's next occurrence after from.
type NextRunFunc func(job Job, from time.Time) (time.Time, error)

// Store persists scheduled jobs and the lifecycle of their runs.
type Store interface {
	CreateJob(ctx context.Context, job Job) error
	GetJob(ctx context.Context, jobID string) (Job, error)
	ListJobs(ctx context.Context, projectID string) ([]Job, error)
	ListActiveJobs(ctx context.Context, nodeID string) ([]Job, error)
	SaveJob(ctx context.Context, job Job) error
	DeleteJob(ctx context.Context, jobID string) error
	ClaimOccurrence(
		ctx context.Context,
		jobID string,
		expected, now time.Time,
		runID string,
		next NextRunFunc,
	) (Job, Run, error)
	FastForwardOverdue(
		ctx context.Context,
		nodeID string,
		now time.Time,
		protected map[string]bool,
		next NextRunFunc,
	) error
	CreateRun(ctx context.Context, run Run) error
	ListRuns(ctx context.Context, jobID string, limit int) ([]Run, error)
	MarkRunStarted(ctx context.Context, runID string, at time.Time) (bool, error)
	CompleteRun(ctx context.Context, runID string, result Result, at time.Time) error
	InterruptUnfinishedRuns(ctx context.Context, nodeID string, at time.Time) error
}

// AgentRequest is one agent prompt a run executes.
type AgentRequest struct {
	RunID       string
	JobName     string
	ProjectID   string
	ProjectPath string
	AgentKind   string
	Prompt      string
	Model       string
}

// AgentRun is what an agent left after a run: its last reply or output, and
// the session it ran in when the agent keeps one that can be opened.
type AgentRun struct {
	Output    string
	SessionID string
}

// RunAgentFunc runs one agent prompt and stops when ctx ends; the run's
// timeout reaches it as ctx's deadline.
type RunAgentFunc func(ctx context.Context, req AgentRequest) (AgentRun, error)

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
	ProjectPath   func(ctx context.Context, projectID string) string
	// NodeID identifies this daemon; jobs only run on their own node.
	NodeID string
	// RunAgent executes a run's agent.
	RunAgent RunAgentFunc
	// ScheduleChanged tells the scheduler to re-read the active jobs.
	ScheduleChanged func()
	// Changed reports a change to a job or its runs, whoever made it, so
	// views of them can refresh. Optional.
	Changed func(jobID, change string)
	// LaunchRun executes a manual run in the background, bound to the
	// daemon's lifetime.
	LaunchRun func(Claim)
	Now       func() time.Time
}

// Service implements the scheduledJob.* RPC namespace and the scheduler
// callbacks.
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
	return s.deps.Store.ListJobs(ctx, req.ProjectID)
}

// Get returns one job.
func (s *Service) Get(ctx context.Context, req rpc.ScheduledJobRefParams) (Job, error) {
	return s.storedJob(ctx, req.JobID)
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
		CreatedAt: FormatTime(now),
		UpdatedAt: FormatTime(now),
	}
	applyDefinition(&job, definition)
	if err := s.scheduleNext(&job, now); err != nil {
		return Job{}, err
	}
	if err := s.deps.Store.CreateJob(ctx, job); err != nil {
		return Job{}, err
	}
	s.scheduleChanged()
	s.changed(job.ID, ChangeCreated)
	return job, nil
}

// Update edits a job's definition. The next run is recomputed when the
// schedule changed or the job is active.
func (s *Service) Update(ctx context.Context, req rpc.ScheduledJobUpdateParams) (Job, error) {
	job, err := s.storedJob(ctx, req.JobID)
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
	return s.save(ctx, job)
}

// Pause stops a job from being scheduled; manual runs stay possible.
func (s *Service) Pause(ctx context.Context, req rpc.ScheduledJobRefParams) (Job, error) {
	job, err := s.storedJob(ctx, req.JobID)
	if err != nil {
		return Job{}, err
	}
	job.Status = StatusPaused
	return s.save(ctx, job)
}

// Resume reactivates a job from its next future occurrence.
func (s *Service) Resume(ctx context.Context, req rpc.ScheduledJobRefParams) (Job, error) {
	job, err := s.storedJob(ctx, req.JobID)
	if err != nil {
		return Job{}, err
	}
	job.Status = StatusActive
	if err := s.scheduleNext(&job, s.now()); err != nil {
		return Job{}, err
	}
	return s.save(ctx, job)
}

// Delete removes a job and its runs.
func (s *Service) Delete(ctx context.Context, req rpc.ScheduledJobRefParams) (rpc.OKResult, error) {
	job, err := s.storedJob(ctx, req.JobID)
	if err != nil {
		return rpc.OKResult{}, err
	}
	if err := s.deps.Store.DeleteJob(ctx, job.ID); err != nil {
		return rpc.OKResult{}, toRPCError(err, job.ID)
	}
	s.scheduleChanged()
	s.changed(job.ID, ChangeDeleted)
	return rpc.OKResult{OK: true}, nil
}

func (s *Service) save(ctx context.Context, job Job) (Job, error) {
	job.UpdatedAt = FormatTime(s.now())
	if err := s.deps.Store.SaveJob(ctx, job); err != nil {
		return Job{}, toRPCError(err, job.ID)
	}
	s.scheduleChanged()
	s.changed(job.ID, ChangeUpdated)
	return job, nil
}

func (s *Service) scheduleNext(job *Job, from time.Time) error {
	next, err := NextRunAt(job.CronExpression, job.Timezone, from)
	if err != nil {
		return invalidParams(err.Error())
	}
	job.NextRunAt = FormatTime(next)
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

// storedJob loads a job.
func (s *Service) storedJob(ctx context.Context, jobID string) (Job, error) {
	job, err := s.deps.Store.GetJob(ctx, jobID)
	if err != nil {
		return Job{}, toRPCError(err, jobID)
	}
	return job, nil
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
