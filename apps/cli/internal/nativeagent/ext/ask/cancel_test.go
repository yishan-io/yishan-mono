package ask

import (
	"context"
	"encoding/json"
	"testing"

	"yishan/apps/cli/internal/nativeagent/ext/canceltest"
	"yishan/apps/cli/internal/nativeagent/ui"
)

// blockingPort waits for an answer until the call's context ends.
type blockingPort struct{ *canceltest.Blocker }

func (p blockingPort) Ask(ctx context.Context, _ ui.Question) (ui.Answer, error) {
	return ui.Answer{}, p.Block(ctx)
}

func (blockingPort) Notify(string, ui.Level) {}

func TestToolStopsWhenItsContextEnds(t *testing.T) {
	port := blockingPort{canceltest.NewBlocker()}
	raw := json.RawMessage(`{"question":"Which DB?","options":[{"title":"sqlite"}]}`)
	canceltest.Check(t, port.Started(), func(ctx context.Context) error {
		_, err := definition(port).Execute(ctx, "call-1", raw, nil)
		return err
	})
}
