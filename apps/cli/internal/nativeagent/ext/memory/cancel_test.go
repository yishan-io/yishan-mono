package memory

import (
	"context"
	"encoding/json"
	"testing"

	"yishan/apps/cli/internal/memory"
	"yishan/apps/cli/internal/memory/index"
	"yishan/apps/cli/internal/nativeagent/ext/canceltest"
	"yishan/apps/cli/internal/nativeagent/scope"
)

// blockingBackend searches until the call's context ends.
type blockingBackend struct {
	fakeBackend
	*canceltest.Blocker
}

func (b *blockingBackend) Search(ctx context.Context, _ memory.SearchRequest) ([]index.SearchResult, error) {
	return nil, b.Block(ctx)
}

func TestToolsStopWhenTheirContextEnds(t *testing.T) {
	backend := &blockingBackend{Blocker: canceltest.NewBlocker()}
	o := &operations{backend: backend, scope: scope.Scope{ProjectID: "p1"}}
	for _, tool := range o.tools() {
		if tool.Name != "memory_search" {
			continue
		}
		canceltest.Check(t, backend.Started(), func(ctx context.Context) error {
			_, err := tool.Execute(ctx, "call", json.RawMessage(`{"query":"bun"}`), nil)
			return err
		})
		return
	}
	t.Fatal("no memory_search")
}
