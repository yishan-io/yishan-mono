// Package repository owns token-usage persistence: the hourly-row repository
// interface and the conversion between the normalized usage records scanners
// produce and the hourly usage model. Scanners never touch the database.
package repository

import (
	"context"

	"yishan/apps/cli/internal/tokenusage"
	"yishan/apps/cli/internal/tokenusage/record"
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

// ToHourlyRows converts normalized scanner records into hourly rows for persistence.
func ToHourlyRows(records []record.UsageRecord) []tokenusage.HourlyUsageRow {
	rows := make([]tokenusage.HourlyUsageRow, 0, len(records))
	for _, r := range records {
		rows = append(rows, tokenusage.HourlyUsageRow{
			ProjectID:             r.ProjectID,
			WorkspaceID:           r.WorkspaceID,
			WorkspacePath:         r.WorkspacePath,
			OrganizationID:        r.OrganizationID,
			AgentKind:             r.AgentKind,
			Model:                 r.Model,
			ModelNormalized:       r.ModelNormalized,
			BucketStartHourUTC:    r.BucketStartHourUTC,
			InputTokens:           r.InputTokens,
			OutputTokens:          r.OutputTokens,
			CachedInputTokens:     r.CachedInputTokens,
			CachedWriteTokens:     r.CachedWriteTokens,
			ReasoningTokens:       r.ReasoningTokens,
			TotalTokens:           r.TotalTokens,
			TotalCostMicrosUSD:    r.TotalCostMicrosUSD,
			CostSource:            tokenusage.CostSource(r.CostSource),
			EventCount:            r.EventCount,
			SessionCount:          r.SessionCount,
			TurnCount:             r.TurnCount,
			ToolCallCount:         r.ToolCallCount,
			AttributionConfidence: tokenusage.AttributionConfidence(r.AttributionConfidence),
			ScannerSourceKind:     tokenusage.ScannerSourceKind(r.ScannerSourceKind),
			ScannerSourceID:       r.ScannerSourceID,
			IngestedAt:            r.IngestedAt,
			RunID:                 r.RunID,
			UpdatedAt:             r.UpdatedAt,
			Dirty:                 r.Dirty,
			LastSyncedAt:          r.LastSyncedAt,
		})
	}
	return rows
}
