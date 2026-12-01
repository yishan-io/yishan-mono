// Package scheduledjob is the Node application service for the scheduledJob.*
// RPC namespace. Scheduled jobs run on the daemon that owns them: definitions
// and runs live in the local database, the local scheduler claims due
// occurrences from it, and runs execute an agent in the project's primary
// checkout on this node.
package scheduledjob

import (
	"context"
	"errors"
	"fmt"
	"strings"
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
	ListJobs(ctx context.Context, organizationID, projectID string) ([]Job, error)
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

// RunAgentFunc runs one agent prompt in projectPath and returns its output.
type RunAgentFunc func(ctx context.Context, agentKind, prompt, model, projectPath string) (string, error)

// Deps are the explicit dependencies of the scheduled job service.
type Deps struct {
	Store               Store
	ProjectOrganization func(ctx context.Context, projectID string) (organizationID string, found bool, err error)
	ProjectPath         func(ctx context.Context, projectID string) string
	// NodeID identifies this daemon; jobs only run on their own node.
	NodeID string
	// RunAgent executes a run's agent.
	RunAgent RunAgentFunc
	// ScheduleChanged tells the scheduler to re-read the active jobs.
	ScheduleChanged func()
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

// Register binds the scheduled-job methods to their typed implementations.
func (s *Service) Register(router *rpc.Router) {
	rpc.Register(router, rpc.MethodScheduledJobList, s.List)
	rpc.Register(router, rpc.MethodScheduledJobCreate, s.Create)
	rpc.Register(router, rpc.MethodScheduledJobUpdate, s.Update)
	rpc.Register(router, rpc.MethodScheduledJobPause, s.Pause)
	rpc.Register(router, rpc.MethodScheduledJobResume, s.Resume)
	rpc.Register(router, rpc.MethodScheduledJobDelete, s.Delete)
	rpc.Register(router, rpc.MethodScheduledJobListRuns, s.ListRuns)
	rpc.Register(router, rpc.MethodScheduledJobRunNow, s.RunNow)
}

// SetRuntime attaches the scheduler hooks, which are composed after the
// service.
func (s *Service) SetRuntime(scheduleChanged func(), launchRun func(Claim)) {
	s.deps.ScheduleChanged, s.deps.LaunchRun = scheduleChanged, launchRun
}

func (s *Service) now() time.Time {
	return s.deps.Now().UTC()
}

func (s *Service) scheduleChanged() {
	if s.deps.ScheduleChanged != nil {
		s.deps.ScheduleChanged()
	}
}

// List returns an organization's jobs.
func (s *Service) List(ctx context.Context, req rpc.ScheduledJobListParams) ([]Job, error) {
	if strings.TrimSpace(req.OrganizationID) == "" {
		return nil, invalidParams("organizationId is required")
	}
	return s.deps.Store.ListJobs(ctx, req.OrganizationID, strings.TrimSpace(req.ProjectID))
}

// Create adds a job for a project of this node and schedules its first run.
func (s *Service) Create(ctx context.Context, req rpc.ScheduledJobCreateParams) (Job, error) {
	if err := s.requireLocalNode(req.NodeID); err != nil {
		return Job{}, err
	}
	if err := s.requireProject(ctx, req.OrganizationID, req.ProjectID); err != nil {
		return Job{}, err
	}
	definition, err := Definition{Name: req.Name, AgentKind: req.AgentKind, Prompt: req.Prompt, Model: req.Model,
		Command: req.Command, CronExpression: req.CronExpression, Timezone: req.Timezone}.Normalize()
	if err != nil {
		return Job{}, invalidParams(err.Error())
	}
	now := s.now()
	job := Job{
		ID:             uuid.Must(uuid.NewV7()).String(),
		OrganizationID: req.OrganizationID,
		ProjectID:      req.ProjectID,
		NodeID:         s.deps.NodeID,
		Status:         StatusActive,
		CreatedAt:      FormatTime(now),
		UpdatedAt:      FormatTime(now),
	}
	applyDefinition(&job, definition)
	if err := s.scheduleNext(&job, now); err != nil {
		return Job{}, err
	}
	if err := s.deps.Store.CreateJob(ctx, job); err != nil {
		return Job{}, err
	}
	s.scheduleChanged()
	return job, nil
}

// Update edits a job's definition. The next run is recomputed when the
// schedule changed or the job is active.
func (s *Service) Update(ctx context.Context, req rpc.ScheduledJobUpdateParams) (Job, error) {
	job, err := s.ownedJob(ctx, req.OrganizationID, req.JobID)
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
	job, err := s.ownedJob(ctx, req.OrganizationID, req.JobID)
	if err != nil {
		return Job{}, err
	}
	job.Status = StatusPaused
	return s.save(ctx, job)
}

// Resume reactivates a job from its next future occurrence.
func (s *Service) Resume(ctx context.Context, req rpc.ScheduledJobRefParams) (Job, error) {
	job, err := s.ownedJob(ctx, req.OrganizationID, req.JobID)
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
	job, err := s.ownedJob(ctx, req.OrganizationID, req.JobID)
	if err != nil {
		return rpc.OKResult{}, err
	}
	if err := s.deps.Store.DeleteJob(ctx, job.ID); err != nil {
		return rpc.OKResult{}, toRPCError(err, job.ID)
	}
	s.scheduleChanged()
	return rpc.OKResult{OK: true}, nil
}

func (s *Service) save(ctx context.Context, job Job) (Job, error) {
	job.UpdatedAt = FormatTime(s.now())
	if err := s.deps.Store.SaveJob(ctx, job); err != nil {
		return Job{}, toRPCError(err, job.ID)
	}
	s.scheduleChanged()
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
}

func mergeDefinition(job Job, req rpc.ScheduledJobUpdateParams) Definition {
	definition := Definition{Name: job.Name, AgentKind: job.AgentKind, Prompt: job.Prompt, Model: job.Model,
		Command: job.Command, CronExpression: job.CronExpression, Timezone: job.Timezone}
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
	return definition
}

func (s *Service) requireLocalNode(nodeID string) error {
	if trimmed := strings.TrimSpace(nodeID); trimmed != "" && trimmed != s.deps.NodeID {
		return invalidParams("scheduled jobs run on the machine that owns them; nodeId must be this daemon's node")
	}
	return nil
}

func (s *Service) requireProject(ctx context.Context, organizationID string, projectID string) error {
	if strings.TrimSpace(organizationID) == "" || strings.TrimSpace(projectID) == "" {
		return invalidParams("organizationId and projectId are required")
	}
	owner, found, err := s.deps.ProjectOrganization(ctx, projectID)
	if err == nil && (!found || owner != organizationID) {
		return rpc.NewRPCError(rpc.CodeNotFound, "project not found: "+projectID)
	}
	return err
}

// ownedJob loads a job and checks it belongs to organizationID.
func (s *Service) ownedJob(ctx context.Context, organizationID string, jobID string) (Job, error) {
	job, err := s.deps.Store.GetJob(ctx, strings.TrimSpace(jobID))
	if err != nil {
		return Job{}, toRPCError(err, jobID)
	}
	if strings.TrimSpace(organizationID) != "" && job.OrganizationID != organizationID {
		return Job{}, toRPCError(ErrJobNotFound, jobID)
	}
	return job, nil
}

func invalidParams(message string) error {
	return rpc.NewRPCError(rpc.CodeInvalidParams, message)
}

func toRPCError(err error, jobID string) error {
	if errors.Is(err, ErrJobNotFound) {
		return rpc.NewRPCError(rpc.CodeNotFound, "scheduled job not found: "+jobID)
	}
	if err != nil {
		return fmt.Errorf("scheduled job %q: %w", jobID, err)
	}
	return nil
}
