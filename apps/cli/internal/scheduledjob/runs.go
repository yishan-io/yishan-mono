package scheduledjob

import (
	"context"
	"errors"
	"os"
	"strings"
	"time"

	"yishan/apps/cli/internal/rpc"

	"github.com/google/uuid"
	"github.com/rs/zerolog/log"
)

const (
	defaultRunListLimit = 20
	maxRunListLimit     = 100
	maxResponseBody     = 4096
	maxErrorMessage     = 1000

	errorCodePathMissing  = "PROJECT_PATH_MISSING"
	errorCodePathNotFound = "PROJECT_PATH_NOT_FOUND"
	errorCodeAgentFailed  = "AGENT_EXECUTION_FAILED"
	errorCodeTimeout      = "AGENT_TIMEOUT"
	errorCodeUnavailable  = "AGENT_UNAVAILABLE"
)

// Claim is one run ready to execute.
type Claim struct {
	JobID        string
	JobName      string
	ProjectID    string
	RunID        string
	ScheduledFor time.Time
	AgentKind    string
	Prompt       string
	Model        string
	ProjectPath  string
	Timeout      time.Duration
	NextRunAt    time.Time
}

// RunNowResult acknowledges a manual run and returns its persisted record.
type RunNowResult struct {
	OK  bool `json:"ok"`
	Run Run  `json:"run"`
}

// ListRuns returns a job's recent runs.
func (s *Service) ListRuns(ctx context.Context, req rpc.ScheduledJobListRunsParams) ([]Run, error) {
	job, err := s.storedJob(ctx, req.JobID)
	if err != nil {
		return nil, err
	}
	limit := req.Limit
	if limit <= 0 {
		limit = defaultRunListLimit
	}
	return s.deps.Store.ListRuns(ctx, job.ID, min(limit, maxRunListLimit))
}

// RunNow records a manual run and starts it in the background. Paused jobs
// can still be run manually.
func (s *Service) RunNow(ctx context.Context, req rpc.ScheduledJobRefParams) (RunNowResult, error) {
	job, err := s.storedJob(ctx, req.JobID)
	if err != nil {
		return RunNowResult{}, err
	}
	if s.deps.LaunchRun == nil {
		return RunNowResult{}, rpc.NewError(rpc.CodeServerError, "the scheduled job runner is not available")
	}
	now := s.now()
	run := NewPendingRun(
		job,
		uuid.Must(uuid.NewV7()).String(),
		FormatTime(now),
		TriggerManual,
		now,
	)
	if err := s.deps.Store.CreateRun(ctx, run); err != nil {
		return RunNowResult{}, err
	}
	s.changed(job.ID, ChangeRun)
	s.deps.LaunchRun(s.claimFor(ctx, job, run.ID, now))
	return RunNowResult{OK: true, Run: run}, nil
}

func (s *Service) claimFor(ctx context.Context, job Job, runID string, scheduledFor time.Time) Claim {
	nextRunAt, _ := ParseTime(job.NextRunAt)
	claim := Claim{
		JobID:        job.ID,
		JobName:      job.Name,
		ProjectID:    job.ProjectID,
		RunID:        runID,
		ScheduledFor: scheduledFor,
		AgentKind:    job.AgentKind,
		Prompt:       job.Prompt,
		ProjectPath:  s.projectPath(ctx, job.ProjectID),
		Timeout:      time.Duration(job.TimeoutSeconds) * time.Second,
		NextRunAt:    nextRunAt,
	}
	if job.Model != nil {
		claim.Model = *job.Model
	}
	return claim
}

// projectPath returns the project's primary checkout on this node.
func (s *Service) projectPath(ctx context.Context, projectID string) string {
	return s.deps.ProjectPath(ctx, projectID)
}

// Execute runs a claimed occurrence to completion and records its result.
// A run that is no longer pending (already started elsewhere) is skipped.
func (s *Service) Execute(ctx context.Context, claim Claim) {
	started, err := s.deps.Store.MarkRunStarted(ctx, claim.RunID, s.now())
	if err != nil || !started {
		if err != nil {
			log.Warn().Err(err).Str("runId", claim.RunID).Msg("start scheduled job run failed")
		}
		return
	}
	s.changed(claim.JobID, ChangeRun)
	result := normalizeResult(s.runAgent(ctx, claim))
	result.AgentKind = claim.AgentKind
	// Record the result even when ctx was canceled mid-run.
	if err := s.deps.Store.CompleteRun(context.WithoutCancel(ctx), claim.RunID, result, s.now()); err != nil {
		log.Warn().Err(err).Str("runId", claim.RunID).Msg("record scheduled job run result failed")
	}
	s.changed(claim.JobID, ChangeRun)
}

func (s *Service) runAgent(ctx context.Context, claim Claim) Result {
	if claim.ProjectPath == "" {
		return failure(errorCodePathMissing, "scheduled job project path is missing")
	}
	if _, err := os.Stat(claim.ProjectPath); errors.Is(err, os.ErrNotExist) {
		return failure(errorCodePathNotFound, "scheduled job project path does not exist")
	}
	timeout := runTimeout(claim)
	runCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	ran, err := s.deps.RunAgent(runCtx, AgentRequest{
		RunID: claim.RunID, JobName: claim.JobName, ProjectID: claim.ProjectID, ProjectPath: claim.ProjectPath,
		AgentKind: claim.AgentKind, Prompt: claim.Prompt, Model: claim.Model,
	})
	result := Result{Status: RunSucceeded, ResponseBody: ran.Output, SessionID: ran.SessionID}
	switch {
	case errors.Is(runCtx.Err(), context.DeadlineExceeded) && ctx.Err() == nil:
		result.Status, result.ErrorCode = RunFailed, errorCodeTimeout
		result.ErrorMessage = "the agent ran past the job's timeout (" + timeout.String() + ")"
	case errors.Is(err, ErrAgentUnavailable):
		result.Status, result.ErrorCode, result.ErrorMessage = RunFailed, errorCodeUnavailable, err.Error()
	case err != nil:
		result.Status, result.ErrorCode, result.ErrorMessage = RunFailed, errorCodeAgentFailed, err.Error()
	}
	return result
}

// runTimeout is the claim's timeout, or the default for a claim without one.
func runTimeout(claim Claim) time.Duration {
	if claim.Timeout <= 0 {
		return DefaultTimeout
	}
	return claim.Timeout
}

// Recover fails runs a previous daemon process left unfinished.
func (s *Service) Recover(ctx context.Context) error {
	return s.deps.Store.InterruptUnfinishedRuns(ctx, s.deps.NodeID, s.now())
}

func failure(code string, message string) Result {
	return Result{Status: RunFailed, ErrorCode: code, ErrorMessage: message}
}

func normalizeResult(result Result) Result {
	result.ResponseBody = truncateUTF16(result.ResponseBody, maxResponseBody)
	result.ErrorMessage = truncateUTF16(result.ErrorMessage, maxErrorMessage)
	return result
}

// truncateUTF16 keeps at most maxCodeUnits UTF-16 code units, the unit the
// desktop and the previous api-service limits count in.
func truncateUTF16(text string, maxCodeUnits int) string {
	normalized := strings.ToValidUTF8(text, "�")
	codeUnits := 0
	for index, character := range normalized {
		width := 1
		if character > 0xFFFF {
			width = 2
		}
		if codeUnits+width > maxCodeUnits {
			return normalized[:index]
		}
		codeUnits += width
	}
	return normalized
}
