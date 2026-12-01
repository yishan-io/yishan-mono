// Package scheduledjob is the Node application service for the scheduledJob.*
// RPC namespace. Scheduled jobs run on the daemon that owns them: definitions
// and runs live in the local database, the local scheduler claims due
// occurrences from it, and runs execute an agent in the project's primary
// checkout on this node.
package scheduledjob

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"

	"yishan/apps/cli/internal/platform/sqlite"
	"yishan/apps/cli/internal/rpc"
	domain "yishan/apps/cli/internal/scheduledjob"
	jobstore "yishan/apps/cli/internal/scheduledjob/store"

	"github.com/google/uuid"
)

// RunAgentFunc runs one agent prompt in projectPath and returns its output.
type RunAgentFunc func(ctx context.Context, agentKind, prompt, model, projectPath string) (string, error)

// Deps are the explicit dependencies of the scheduled job service.
type Deps struct {
	Database *sql.DB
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

func (s *Service) store() *jobstore.ScheduledJobStore {
	return jobstore.NewScheduledJobStore(s.deps.Database)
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
func (s *Service) List(ctx context.Context, req rpc.ScheduledJobListParams) ([]domain.Job, error) {
	if strings.TrimSpace(req.OrganizationID) == "" {
		return nil, invalidParams("organizationId is required")
	}
	return s.store().ListJobs(ctx, req.OrganizationID, strings.TrimSpace(req.ProjectID))
}

// Create adds a job for a project of this node and schedules its first run.
func (s *Service) Create(ctx context.Context, req rpc.ScheduledJobCreateParams) (domain.Job, error) {
	if err := s.requireLocalNode(req.NodeID); err != nil {
		return domain.Job{}, err
	}
	if err := s.requireProject(ctx, req.OrganizationID, req.ProjectID); err != nil {
		return domain.Job{}, err
	}
	definition, err := domain.Definition{Name: req.Name, AgentKind: req.AgentKind, Prompt: req.Prompt, Model: req.Model,
		Command: req.Command, CronExpression: req.CronExpression, Timezone: req.Timezone}.Normalize()
	if err != nil {
		return domain.Job{}, invalidParams(err.Error())
	}
	now := s.now()
	job := domain.Job{
		ID:             uuid.Must(uuid.NewV7()).String(),
		OrganizationID: req.OrganizationID,
		ProjectID:      req.ProjectID,
		NodeID:         s.deps.NodeID,
		Status:         domain.StatusActive,
		CreatedAt:      domain.FormatTime(now),
		UpdatedAt:      domain.FormatTime(now),
	}
	applyDefinition(&job, definition)
	if err := s.scheduleNext(&job, now); err != nil {
		return domain.Job{}, err
	}
	if err := s.store().CreateJob(ctx, job); err != nil {
		return domain.Job{}, err
	}
	s.scheduleChanged()
	return job, nil
}

// Update edits a job's definition. The next run is recomputed when the
// schedule changed or the job is active.
func (s *Service) Update(ctx context.Context, req rpc.ScheduledJobUpdateParams) (domain.Job, error) {
	job, err := s.ownedJob(ctx, req.OrganizationID, req.JobID)
	if err != nil {
		return domain.Job{}, err
	}
	if req.NodeID != nil {
		if err := s.requireLocalNode(*req.NodeID); err != nil {
			return domain.Job{}, err
		}
	}
	definition, err := mergeDefinition(job, req).Normalize()
	if err != nil {
		return domain.Job{}, invalidParams(err.Error())
	}
	scheduleChanged := definition.CronExpression != job.CronExpression || definition.Timezone != job.Timezone
	applyDefinition(&job, definition)
	if scheduleChanged || job.Status == domain.StatusActive {
		if err := s.scheduleNext(&job, s.now()); err != nil {
			return domain.Job{}, err
		}
	}
	return s.save(ctx, job)
}

// Pause stops a job from being scheduled; manual runs stay possible.
func (s *Service) Pause(ctx context.Context, req rpc.ScheduledJobRefParams) (domain.Job, error) {
	job, err := s.ownedJob(ctx, req.OrganizationID, req.JobID)
	if err != nil {
		return domain.Job{}, err
	}
	job.Status = domain.StatusPaused
	return s.save(ctx, job)
}

// Resume reactivates a job from its next future occurrence.
func (s *Service) Resume(ctx context.Context, req rpc.ScheduledJobRefParams) (domain.Job, error) {
	job, err := s.ownedJob(ctx, req.OrganizationID, req.JobID)
	if err != nil {
		return domain.Job{}, err
	}
	job.Status = domain.StatusActive
	if err := s.scheduleNext(&job, s.now()); err != nil {
		return domain.Job{}, err
	}
	return s.save(ctx, job)
}

// Delete removes a job and its runs.
func (s *Service) Delete(ctx context.Context, req rpc.ScheduledJobRefParams) (rpc.OKResult, error) {
	job, err := s.ownedJob(ctx, req.OrganizationID, req.JobID)
	if err != nil {
		return rpc.OKResult{}, err
	}
	if err := s.store().DeleteJob(ctx, job.ID); err != nil {
		return rpc.OKResult{}, toRPCError(err, job.ID)
	}
	s.scheduleChanged()
	return rpc.OKResult{OK: true}, nil
}

func (s *Service) save(ctx context.Context, job domain.Job) (domain.Job, error) {
	job.UpdatedAt = domain.FormatTime(s.now())
	if err := s.store().SaveJob(ctx, job); err != nil {
		return domain.Job{}, toRPCError(err, job.ID)
	}
	s.scheduleChanged()
	return job, nil
}

func (s *Service) scheduleNext(job *domain.Job, from time.Time) error {
	next, err := domain.NextRunAt(job.CronExpression, job.Timezone, from)
	if err != nil {
		return invalidParams(err.Error())
	}
	job.NextRunAt = domain.FormatTime(next)
	return nil
}

func applyDefinition(job *domain.Job, definition domain.Definition) {
	job.Name, job.AgentKind, job.Prompt = definition.Name, definition.AgentKind, definition.Prompt
	job.Model, job.Command = definition.Model, definition.Command
	job.CronExpression, job.Timezone = definition.CronExpression, definition.Timezone
}

func mergeDefinition(job domain.Job, req rpc.ScheduledJobUpdateParams) domain.Definition {
	definition := domain.Definition{Name: job.Name, AgentKind: job.AgentKind, Prompt: job.Prompt, Model: job.Model,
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
	project, err := sqlite.NewProjectStore(s.deps.Database).Get(ctx, projectID)
	if errors.Is(err, sqlite.ErrProjectNotFound) || (err == nil && project.OrganizationID != organizationID) {
		return rpc.NewRPCError(rpc.CodeNotFound, "project not found: "+projectID)
	}
	return err
}

// ownedJob loads a job and checks it belongs to organizationID.
func (s *Service) ownedJob(ctx context.Context, organizationID string, jobID string) (domain.Job, error) {
	job, err := s.store().GetJob(ctx, strings.TrimSpace(jobID))
	if err != nil {
		return domain.Job{}, toRPCError(err, jobID)
	}
	if strings.TrimSpace(organizationID) != "" && job.OrganizationID != organizationID {
		return domain.Job{}, toRPCError(domain.ErrJobNotFound, jobID)
	}
	return job, nil
}

func invalidParams(message string) error {
	return rpc.NewRPCError(rpc.CodeInvalidParams, message)
}

func toRPCError(err error, jobID string) error {
	if errors.Is(err, domain.ErrJobNotFound) {
		return rpc.NewRPCError(rpc.CodeNotFound, "scheduled job not found: "+jobID)
	}
	if err != nil {
		return fmt.Errorf("scheduled job %q: %w", jobID, err)
	}
	return nil
}
