package schedulejob

import (
	"context"

	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/scheduledjob"
)

// Caller makes one daemon RPC call; *daemonclient.PersistentClient is one.
type Caller interface {
	CallContext(ctx context.Context, method string, params any, out any) error
}

// RPCBackend is the scheduled job service of a daemon, reached over RPC.
type RPCBackend struct{ Caller Caller }

var _ Backend = RPCBackend{}

func call[Out any](ctx context.Context, b RPCBackend, method string, params any) (Out, error) {
	var out Out
	err := b.Caller.CallContext(ctx, method, params, &out)
	return out, err
}

func (b RPCBackend) List(ctx context.Context, req rpc.ScheduledJobListParams) ([]scheduledjob.Job, error) {
	return call[[]scheduledjob.Job](ctx, b, rpc.MethodScheduledJobList, req)
}

// Get finds the job among all of the daemon's jobs, which has no method to
// read one.
func (b RPCBackend) Get(ctx context.Context, req rpc.ScheduledJobRefParams) (scheduledjob.Job, error) {
	jobs, err := b.List(ctx, rpc.ScheduledJobListParams{})
	if err != nil {
		return scheduledjob.Job{}, err
	}
	for _, job := range jobs {
		if job.ID == req.JobID {
			return job, nil
		}
	}
	return scheduledjob.Job{}, rpc.NewError(rpc.CodeNotFound, "scheduled job not found: "+req.JobID)
}

func (b RPCBackend) Create(ctx context.Context, req rpc.ScheduledJobCreateParams) (scheduledjob.Job, error) {
	return call[scheduledjob.Job](ctx, b, rpc.MethodScheduledJobCreate, req)
}

func (b RPCBackend) Update(ctx context.Context, req rpc.ScheduledJobUpdateParams) (scheduledjob.Job, error) {
	return call[scheduledjob.Job](ctx, b, rpc.MethodScheduledJobUpdate, req)
}

func (b RPCBackend) Pause(ctx context.Context, req rpc.ScheduledJobRefParams) (scheduledjob.Job, error) {
	return call[scheduledjob.Job](ctx, b, rpc.MethodScheduledJobPause, req)
}

func (b RPCBackend) Resume(ctx context.Context, req rpc.ScheduledJobRefParams) (scheduledjob.Job, error) {
	return call[scheduledjob.Job](ctx, b, rpc.MethodScheduledJobResume, req)
}

func (b RPCBackend) Delete(ctx context.Context, req rpc.ScheduledJobRefParams) (rpc.OKResult, error) {
	return call[rpc.OKResult](ctx, b, rpc.MethodScheduledJobDelete, req)
}

func (b RPCBackend) ListRuns(ctx context.Context, req rpc.ScheduledJobListRunsParams) ([]scheduledjob.Run, error) {
	return call[[]scheduledjob.Run](ctx, b, rpc.MethodScheduledJobListRuns, req)
}

func (b RPCBackend) RunNow(ctx context.Context, req rpc.ScheduledJobRefParams) (scheduledjob.RunNowResult, error) {
	return call[scheduledjob.RunNowResult](ctx, b, rpc.MethodScheduledJobRunNow, req)
}
