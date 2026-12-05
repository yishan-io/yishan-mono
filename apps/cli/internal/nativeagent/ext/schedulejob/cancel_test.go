package schedulejob

import (
	"context"
	"encoding/json"
	"testing"

	"yishan/apps/cli/internal/nativeagent/canceltest"
	"yishan/apps/cli/internal/rpc"
	"yishan/apps/cli/internal/scheduledjob"
)

// blockingBackend lists jobs until the call's context ends.
type blockingBackend struct {
	fakeBackend
	*canceltest.Blocker
}

func (b *blockingBackend) List(ctx context.Context, _ rpc.ScheduledJobListParams) ([]scheduledjob.Job, error) {
	return nil, b.Block(ctx)
}

func TestToolsStopWhenTheirContextEnds(t *testing.T) {
	backend := &blockingBackend{Blocker: canceltest.NewBlocker()}
	for _, definition := range sessionTools(backend).definitions() {
		if definition.Name != "scheduled_job_list" {
			continue
		}
		canceltest.Check(t, backend.Started(), func(ctx context.Context) error {
			_, err := definition.Execute(ctx, "call-1", json.RawMessage(`{}`), nil)
			return err
		})
		return
	}
	t.Fatal("no scheduled_job_list")
}
