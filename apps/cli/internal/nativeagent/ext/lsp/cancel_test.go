package lsp

import (
	"context"
	"encoding/json"
	"testing"

	"yishan/apps/cli/internal/nativeagent/ext/canceltest"
)

// The configured timeout is 5s: the call returns because its context ended.
func TestToolsStopWhenTheirContextEnds(t *testing.T) {
	agentDir, project := workspace(t, "hang", "", map[string]string{"a.foo": "one\n"})
	canceltest.Check(t, nil, func(ctx context.Context) error {
		_, err := executeDiagnostics(ctx, agentDir, project, json.RawMessage(`{"server": "fake"}`))
		return err
	})
}
