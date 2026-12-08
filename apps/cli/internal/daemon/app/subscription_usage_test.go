package app

import (
	"context"
	"testing"

	"yishan/apps/cli/internal/subscriptionusage"
)

func TestObserveCodexUsage_RecordsRateLimitsEvent(t *testing.T) {
	usage := subscriptionusage.NewService(subscriptionusage.Deps{})
	observer := observeCodexUsage(usage)

	observer.StreamEvent(map[string]any{"type": "response.output_text.delta", "delta": "hi"})
	observer.StreamEvent(map[string]any{
		"type": "codex.rate_limits",
		"rate_limits": map[string]any{
			"primary": map[string]any{"used_percent": 9.0, "window_minutes": 300.0},
		},
	})

	result, _ := usage.List(context.Background())
	if len(result.Snapshots) != 1 || result.Snapshots[0].Windows[0].UsedPercent != 9 ||
		result.Snapshots[0].Source != subscriptionusage.SourceAgentResponse {
		t.Errorf("snapshots = %+v", result.Snapshots)
	}
}
