package workspace

import (
	"context"
	"encoding/json"
	"testing"

	"yishan/apps/cli/internal/nativeagent/ext/canceltest"
)

// blockingBackend creates a workspace until the call's context ends.
type blockingBackend struct {
	fakeBackend
	*canceltest.Blocker
}

func (b *blockingBackend) Create(ctx context.Context, _ CreateRequest) (Created, error) {
	return Created{}, b.Block(ctx)
}

func TestToolsStopWhenTheirContextEnds(t *testing.T) {
	backend := &blockingBackend{Blocker: canceltest.NewBlocker()}
	for _, definition := range (tools{backend: backend, scope: sessionScope}).definitions() {
		if definition.Name != "workspace_create" {
			continue
		}
		canceltest.Check(t, backend.Started(), func(ctx context.Context) error {
			_, err := definition.Execute(ctx, "call-1", json.RawMessage(`{"branch":"fix"}`), nil)
			return err
		})
		return
	}
	t.Fatal("no workspace_create")
}
