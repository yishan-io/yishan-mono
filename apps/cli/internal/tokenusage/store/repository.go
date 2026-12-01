package store

import (
	"context"

	"yishan/apps/cli/internal/tokenusage"
)

// HourlyUsageRepository is the durable storage the collector needs: replace an
// agent's hourly rows, list dirty rows for sync, mark rows synced, and read
// the sync state, and drop expired rows that can never be uploaded. The SQLite
// implementation lives in tokenusage/store.
type HourlyUsageRepository interface {
	ReplaceAgentHourlyRows(ctx context.Context, agentKind string, rows []tokenusage.HourlyUsageRow) error
	ListDirtyHourlyRows(ctx context.Context) ([]tokenusage.HourlyUsageRow, error)
	MarkHourlyRowsSynced(ctx context.Context, rows []tokenusage.HourlyUsageRow, syncedAt int64) error
	GetHourlyUsageSyncState(ctx context.Context) (tokenusage.HourlyUsageSyncState, error)
	PruneExpiredUnsyncedHourlyRows(ctx context.Context) error
	EnsureCostBackfillStartedAt(ctx context.Context, startedAt int64) (int64, error)
	CostBackfillCompleted(ctx context.Context) (bool, error)
	MarkCostBackfillCompleted(ctx context.Context) error
	BackfillEstimatedCost(ctx context.Context, updatedBefore int64, estimate tokenusage.HourlyUsageCostEstimator,
		options tokenusage.CostBackfillOptions) (int, error)
}
