package task

import (
	"context"
	"encoding/json"
	"testing"

	"yishan/apps/cli/internal/localtask"
	"yishan/apps/cli/internal/nativeagent/ext/canceltest"
)

// blockingBackend lists tasks until the call's context ends.
type blockingBackend struct {
	fakeBackend
	*canceltest.Blocker
}

func (b *blockingBackend) List(ctx context.Context, _ localtask.ListParams) ([]localtask.Task, error) {
	return nil, b.Block(ctx)
}

func TestToolsStopWhenTheirContextEnds(t *testing.T) {
	backend := &blockingBackend{Blocker: canceltest.NewBlocker()}
	ops := operations{backend: backend, projectID: "p1"}
	for _, definition := range ops.tools() {
		if definition.Name != "task_list" {
			continue
		}
		canceltest.Check(t, backend.Started(), func(ctx context.Context) error {
			_, err := definition.Execute(ctx, "call-1", json.RawMessage(`{}`), nil)
			return err
		})
		return
	}
	t.Fatal("no task_list")
}
