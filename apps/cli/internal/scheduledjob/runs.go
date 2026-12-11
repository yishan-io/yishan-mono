package scheduledjob

import (
	"context"

	"yishan/apps/cli/internal/eventhub"
	"yishan/apps/cli/internal/rpc"

	"github.com/google/uuid"
)

const (
	defaultRunListLimit = 20
	maxRunListLimit     = 100
)

// RunNowResult acknowledges a manual run and returns its persisted record.
type RunNowResult struct {
	OK  bool `json:"ok"`
	Run Run  `json:"run"`
}

// ListRuns returns a job's recent runs. Runs a hub policy skipped are not
// job runs and are left out.
func (s *Service) ListRuns(ctx context.Context, req rpc.ScheduledJobListRunsParams) ([]Run, error) {
	job, _, err := s.storedJob(ctx, req.JobID)
	if err != nil {
		return nil, err
	}
	limit := req.Limit
	if limit <= 0 {
		limit = defaultRunListLimit
	}
	runs, err := s.deps.Store.ListRuns(ctx, job.ID, min(limit, maxRunListLimit))
	if err != nil {
		return nil, err
	}
	result := make([]Run, 0, len(runs))
	for _, run := range runs {
		result = append(result, runOf(run))
	}
	return result, nil
}

// RunNow sends a manual run event to the hub, which records the run and
// starts it in the background. Paused jobs can still be run manually.
func (s *Service) RunNow(ctx context.Context, req rpc.ScheduledJobRefParams) (RunNowResult, error) {
	job, _, err := s.storedJob(ctx, req.JobID)
	if err != nil {
		return RunNowResult{}, err
	}
	if s.deps.Ingest == nil {
		return RunNowResult{}, rpc.NewError(rpc.CodeServerError, "the scheduled job runner is not available")
	}
	runs, err := s.deps.Ingest(ctx, eventhub.Event{
		Source: eventhub.SourceManual, Type: eventhub.TypeManualRun, Subject: job.ID, RuleID: job.ID,
		DedupeKey:  eventhub.SourceManual + ":" + uuid.Must(uuid.NewV7()).String(),
		OccurredAt: eventhub.FormatTime(s.now()),
	})
	if err != nil {
		return RunNowResult{}, err
	}
	if len(runs) == 0 {
		return RunNowResult{}, toRPCError(ErrJobNotFound, job.ID)
	}
	return RunNowResult{OK: true, Run: runOf(runs[0])}, nil
}
