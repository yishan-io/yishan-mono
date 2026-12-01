// Package scanner owns provider parsing for token-usage collection: one
// scanner per agent kind reads that agent's local session data into hourly
// usage records. Scanners lets the collector dispatch by agent kind without
// knowing provider names.
package scanner

import (
	"context"

	agentkind "yishan/apps/cli/internal/agent/kind"
	"yishan/apps/cli/internal/tokenusage"
)

// Func scans one agent provider's local session data for hourly token usage.
type Func func(ctx context.Context, input Input) ([]tokenusage.HourlyUsageRow, error)

// Scanners maps agent kinds to their scanners, so the collector dispatches by
// agent kind instead of switching on provider names.
type Scanners map[string]Func

// Default returns the built-in provider set.
func Default() Scanners {
	return Scanners{
		agentkind.Claude:   Claude,
		agentkind.Codex:    Codex,
		agentkind.OpenCode: OpenCode,
		agentkind.Pi:       Pi,
	}
}
