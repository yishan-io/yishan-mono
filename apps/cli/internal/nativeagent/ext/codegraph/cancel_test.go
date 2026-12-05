package codegraph

import (
	"context"
	"encoding/json"
	"testing"

	"yishan/apps/cli/internal/nativeagent/ext/canceltest"
)

// blockingCaller calls CodeGraph until the call's context ends.
type blockingCaller struct{ *canceltest.Blocker }

func (blockingCaller) Available() bool { return true }

func (b blockingCaller) Call(ctx context.Context, _, _ string, _ map[string]any) (string, error) {
	return "", b.Block(ctx)
}

func TestToolsStopWhenTheirContextEnds(t *testing.T) {
	caller := blockingCaller{canceltest.NewBlocker()}
	search := definition(t, caller, t.TempDir(), "codegraph_search")
	canceltest.Check(t, caller.Started(), func(ctx context.Context) error {
		_, err := search.Execute(ctx, "call-1", json.RawMessage(`{"query":"main"}`), nil)
		return err
	})
}
