package schedulejob

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"testing"

	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/scheduledjob"
)

// jobsCaller answers scheduledJob.list with two jobs and every other call
// with an empty result, recording the methods and params.
type jobsCaller struct {
	methods []string
	params  []any
}

func (c *jobsCaller) CallContext(_ context.Context, method string, params any, out any) error {
	c.methods, c.params = append(c.methods, method), append(c.params, params)
	if method != rpc.MethodScheduledJobList {
		return nil
	}
	raw, _ := json.Marshal([]scheduledjob.Job{{ID: "j1", Name: "Digest"}, {ID: "j2", Name: "Deps"}})
	return json.Unmarshal(raw, out)
}

func TestTheRPCBackendCallsTheScheduledJobMethods(t *testing.T) {
	caller := &jobsCaller{}
	b := RPCBackend{Caller: caller}
	ctx := context.Background()
	_, _ = b.List(ctx, rpc.ScheduledJobListParams{ProjectID: "p1"})
	_, _ = b.Create(ctx, rpc.ScheduledJobCreateParams{})
	_, _ = b.Update(ctx, rpc.ScheduledJobUpdateParams{})
	_, _ = b.Pause(ctx, rpc.ScheduledJobRefParams{})
	_, _ = b.Resume(ctx, rpc.ScheduledJobRefParams{})
	_, _ = b.Delete(ctx, rpc.ScheduledJobRefParams{})
	_, _ = b.ListRuns(ctx, rpc.ScheduledJobListRunsParams{})
	_, _ = b.RunNow(ctx, rpc.ScheduledJobRefParams{})
	want := []string{
		rpc.MethodScheduledJobList, rpc.MethodScheduledJobCreate, rpc.MethodScheduledJobUpdate,
		rpc.MethodScheduledJobPause, rpc.MethodScheduledJobResume, rpc.MethodScheduledJobDelete,
		rpc.MethodScheduledJobListRuns, rpc.MethodScheduledJobRunNow,
	}
	if !slices.Equal(caller.methods, want) {
		t.Fatalf("methods = %v, want %v", caller.methods, want)
	}
}

func TestTheRPCBackendGetsAJobFromAllJobs(t *testing.T) {
	caller := &jobsCaller{}
	b := RPCBackend{Caller: caller}
	job, err := b.Get(t.Context(), rpc.ScheduledJobRefParams{JobID: "j2"})
	if err != nil || job.Name != "Deps" {
		t.Fatalf("Get(j2) = %+v, %v", job, err)
	}
	if caller.params[0] != (rpc.ScheduledJobListParams{}) {
		t.Fatalf("listed with %+v, want every project", caller.params[0])
	}
	_, err = b.Get(t.Context(), rpc.ScheduledJobRefParams{JobID: "missing"})
	var rpcErr *rpc.Error
	if !errors.As(err, &rpcErr) || rpcErr.Code != rpc.CodeNotFound {
		t.Fatalf("Get(missing) error = %v, want not found", err)
	}
}
