package automationtool

import (
	"context"
	"encoding/json"
	"testing"

	"yishan/apps/cli/internal/automation"
	"yishan/apps/cli/internal/nativeagent/canceltest"
	"yishan/apps/cli/internal/rpc"
)

// blockingBackend lists automations until the call's context ends.
type blockingBackend struct {
	fakeBackend
	*canceltest.Blocker
}

func (b *blockingBackend) List(ctx context.Context, _ rpc.AutomationListParams) ([]automation.Automation, error) {
	return nil, b.Block(ctx)
}

func TestToolsStopWhenTheirContextEnds(t *testing.T) {
	backend := &blockingBackend{Blocker: canceltest.NewBlocker()}
	for _, definition := range sessionTools(backend).definitions() {
		if definition.Name != "automation_list" {
			continue
		}
		canceltest.Check(t, backend.Started(), func(ctx context.Context) error {
			_, err := definition.Execute(ctx, "call-1", json.RawMessage(`{}`), nil)
			return err
		})
		return
	}
	t.Fatal("no automation_list")
}
