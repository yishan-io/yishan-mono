package store

import (
	"context"

	"yishan/apps/cli/internal/tokenusage"
)

// Repository is the durable storage the collector needs: replace an
// agent's hourly rows, track each agent's last successful scan start, and run
// the cost backfill. The SQLite implementation lives in tokenusage/store.
type Repository interface {
	ReplaceAgentRows(ctx context.Context, agentKind string, rows []tokenusage.HourlyUsageRow) error
	// LastScanAt returns the start time (unix ms) of the agent's last
	// successful scan, or 0 when it has never completed one.
	LastScanAt(ctx context.Context, agentKind string) (int64, error)
	SetLastScanAt(ctx context.Context, agentKind string, startedAt int64) error
	EnsureCostBackfillStartedAt(ctx context.Context, startedAt int64) (int64, error)
	CostBackfillCompleted(ctx context.Context) (bool, error)
	MarkCostBackfillCompleted(ctx context.Context) error
	BackfillEstimatedCost(ctx context.Context, updatedBefore int64, estimate tokenusage.CostEstimator,
		options tokenusage.CostBackfillOptions) (int, error)
}
