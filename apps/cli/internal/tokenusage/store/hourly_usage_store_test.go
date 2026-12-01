package store

import (
	"context"
	"database/sql"
	"testing"
	"time"
	"yishan/apps/cli/internal/platform/sqlite"
	"yishan/apps/cli/internal/tokenusage"
)

func listAllHourlyRows(t *testing.T, store *HourlyUsageStore) []tokenusage.HourlyUsageRow {
	t.Helper()
	queryRows, err := store.database.Query(`SELECT ` + hourlyUsageColumns + ` FROM token_usage_hourly`)
	if err != nil {
		t.Fatalf("query rows: %v", err)
	}
	defer queryRows.Close()
	rows, err := scanHourlyUsageRows(queryRows)
	if err != nil {
		t.Fatalf("scan rows: %v", err)
	}
	return rows
}

func openMigratedStore(t *testing.T) (*HourlyUsageStore, *sql.DB) {
	t.Helper()
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { database.Close() })
	if err := sqlite.Migrate(database); err != nil {
		t.Fatalf("migrate database: %v", err)
	}
	return NewHourlyUsageStore(database), database
}

func TestHourlyUsageStoreKeepsHigherExistingRowOnPartialRescan(t *testing.T) {
	store, _ := openMigratedStore(t)
	bucketStart := time.Now().UTC().Add(-time.Hour).UnixMilli()
	initialRow := newTestHourlyUsageRow(bucketStart, 100)
	initialRow.OrganizationID = "org-1"
	if err := store.ReplaceAgentHourlyRows(
		context.Background(), "claude", []tokenusage.HourlyUsageRow{initialRow},
	); err != nil {
		t.Fatalf("seed rows: %v", err)
	}

	partialRow := newTestHourlyUsageRow(bucketStart, 50)
	partialRow.OrganizationID = "org-1"
	if err := store.ReplaceAgentHourlyRows(
		context.Background(), "claude", []tokenusage.HourlyUsageRow{partialRow},
	); err != nil {
		t.Fatalf("replace partial row: %v", err)
	}

	rows := listAllHourlyRows(t, store)
	if len(rows) != 1 || rows[0].TotalTokens != 100 {
		t.Fatalf("expected the higher existing row to be kept, got %#v", rows)
	}
}

func TestHourlyUsageStoreRecordsLastScanPerAgent(t *testing.T) {
	store, _ := openMigratedStore(t)
	ctx := context.Background()
	if got, err := store.LastAgentScanAt(ctx, "claude"); err != nil || got != 0 {
		t.Fatalf("expected no recorded scan, got %d, %v", got, err)
	}
	if err := store.SetLastAgentScanAt(ctx, "claude", 1_000); err != nil {
		t.Fatalf("set claude scan: %v", err)
	}
	if err := store.SetLastAgentScanAt(ctx, "claude", 2_000); err != nil {
		t.Fatalf("update claude scan: %v", err)
	}
	if err := store.SetLastAgentScanAt(ctx, "codex", 3_000); err != nil {
		t.Fatalf("set codex scan: %v", err)
	}
	if got, _ := store.LastAgentScanAt(ctx, "claude"); got != 2_000 {
		t.Fatalf("expected claude scan 2000, got %d", got)
	}
	if got, _ := store.LastAgentScanAt(ctx, "codex"); got != 3_000 {
		t.Fatalf("expected codex scan 3000, got %d", got)
	}
}

func TestHourlyUsageStoreAggregatesConcurrentSourcesAndKeepsRescansIdempotent(t *testing.T) {
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	defer database.Close()
	if err := sqlite.Migrate(database); err != nil {
		t.Fatalf("migrate database: %v", err)
	}

	store := NewHourlyUsageStore(database)
	bucketStart := time.Now().UTC().Add(-time.Hour).UnixMilli()
	firstSessionRow := newTestHourlyUsageRow(bucketStart, 100)
	firstSessionRow.OutputTokens = 20
	firstSessionRow.TotalTokens = 120
	firstSessionRow.TotalCostMicrosUSD = 250_000
	firstSessionRow.CostSource = tokenusage.CostSourceDirect
	firstSessionRow.ScannerSourceID = "/tmp/session-1.jsonl"
	secondSessionRow := newTestHourlyUsageRow(bucketStart, 80)
	secondSessionRow.OutputTokens = 15
	secondSessionRow.TotalTokens = 95
	secondSessionRow.TotalCostMicrosUSD = 125_000
	secondSessionRow.CostSource = tokenusage.CostSourceDirect
	secondSessionRow.ScannerSourceID = "/tmp/session-2.jsonl"

	rows := []tokenusage.HourlyUsageRow{firstSessionRow, secondSessionRow}
	if err := store.ReplaceAgentHourlyRows(context.Background(), "claude", rows); err != nil {
		t.Fatalf("replace concurrent session rows: %v", err)
	}

	storedRows := listAllHourlyRows(t, store)
	if len(storedRows) != 1 {
		t.Fatalf("expected one aggregated row, got %#v", storedRows)
	}
	aggregatedRow := storedRows[0]
	if aggregatedRow.InputTokens != 180 || aggregatedRow.OutputTokens != 35 || aggregatedRow.TotalTokens != 215 {
		t.Fatalf("expected summed tokens, got %#v", aggregatedRow)
	}
	if aggregatedRow.TotalCostMicrosUSD != 375_000 || aggregatedRow.CostSource != tokenusage.CostSourceDirect {
		t.Fatalf("expected summed direct cost, got %#v", aggregatedRow)
	}
	if aggregatedRow.EventCount != 2 || aggregatedRow.SessionCount != 2 {
		t.Fatalf("expected summed counts, got %#v", aggregatedRow)
	}
	if aggregatedRow.ScannerSourceKind != scannerSourceKindAggregate || aggregatedRow.ScannerSourceID != "" {
		t.Fatalf("expected aggregate source metadata, got %#v", aggregatedRow)
	}

	if err := store.ReplaceAgentHourlyRows(context.Background(), "claude", rows); err != nil {
		t.Fatalf("rescan concurrent session rows: %v", err)
	}
	rescanned := listAllHourlyRows(t, store)
	if len(rescanned) != 1 || rescanned[0] != aggregatedRow {
		t.Fatalf("expected idempotent rescan to leave the row unchanged, got %#v", rescanned)
	}
}

func TestHourlyUsageStorePrunesAllExpiredRows(t *testing.T) {
	store, _ := openMigratedStore(t)
	oldBucket := time.Now().UTC().
		Add(-tokenusage.HourlyUsageRetentionWindow - time.Hour).Truncate(time.Hour).UnixMilli()
	recentBucket := time.Now().UTC().Add(-time.Hour).Truncate(time.Hour).UnixMilli()

	expiredAttributed := newTestHourlyUsageRow(oldBucket, 100)
	expiredAttributed.WorkspaceID = "workspace-1"
	expiredAttributed.OrganizationID = "org-1"
	expiredNoOrg := newTestHourlyUsageRow(oldBucket, 100)
	expiredNoOrg.WorkspaceID = "workspace-2"
	expiredNoWorkspace := newTestHourlyUsageRow(oldBucket, 100)
	expiredNoWorkspace.WorkspaceID = ""
	expiredNoWorkspace.OrganizationID = "org-1"
	recent := newTestHourlyUsageRow(recentBucket, 100)
	recent.WorkspaceID = "workspace-3"
	seed := []tokenusage.HourlyUsageRow{expiredAttributed, expiredNoOrg, expiredNoWorkspace, recent}
	if err := store.ReplaceAgentHourlyRows(context.Background(), "claude", seed); err != nil {
		t.Fatalf("replace rows: %v", err)
	}

	rows := listAllHourlyRows(t, store)
	if len(rows) != 1 || rows[0].WorkspaceID != "workspace-3" {
		t.Fatalf("expected only the recent row to remain, got %#v", rows)
	}
}

func TestHourlyUsageStorePreservesExistingCostOnSameTokenRescan(t *testing.T) {
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	defer database.Close()
	if err := sqlite.Migrate(database); err != nil {
		t.Fatalf("migrate database: %v", err)
	}

	store := NewHourlyUsageStore(database)
	bucketStart := time.Now().UTC().Add(-time.Hour).UnixMilli()
	initialRow := newTestHourlyUsageRow(bucketStart, 100)
	initialRow.TotalCostMicrosUSD = 123_000
	initialRow.CostSource = tokenusage.CostSourceEstimated
	if err := store.ReplaceAgentHourlyRows(
		context.Background(),
		"claude",
		[]tokenusage.HourlyUsageRow{initialRow},
	); err != nil {
		t.Fatalf("seed row: %v", err)
	}

	rescanRow := newTestHourlyUsageRow(bucketStart, 100)
	rescanRow.TotalCostMicrosUSD = 0
	rescanRow.CostSource = tokenusage.CostSourceUnknown
	if err := store.ReplaceAgentHourlyRows(
		context.Background(),
		"claude",
		[]tokenusage.HourlyUsageRow{rescanRow},
	); err != nil {
		t.Fatalf("rescan row: %v", err)
	}

	var cost int64
	if err := database.QueryRow(`SELECT total_cost_micros_usd FROM token_usage_hourly WHERE bucket_start_hour_utc = `+
		`?`, bucketStart).
		Scan(&cost); err != nil {
		t.Fatalf("query row: %v", err)
	}
	if cost != 123_000 {
		t.Fatalf("expected preserved cost 123000, got %d", cost)
	}
}

func TestHourlyUsageStoreBackfillsHistoricalCostBeforeCutoff(t *testing.T) {
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	defer database.Close()
	if err := sqlite.Migrate(database); err != nil {
		t.Fatalf("migrate database: %v", err)
	}

	store := NewHourlyUsageStore(database)
	cutoff := time.Now().UTC().UnixMilli()
	historicalRow := newTestHourlyUsageRow(cutoff-2_000, 100)
	historicalRow.TotalCostMicrosUSD = 0
	historicalRow.UpdatedAt = cutoff - 2_000
	directZeroRow := newTestHourlyUsageRow(cutoff-1_000, 110)
	directZeroRow.BucketStartHourUTC = cutoff - 1_000
	directZeroRow.TotalCostMicrosUSD = 0
	directZeroRow.CostSource = tokenusage.CostSourceDirect
	directZeroRow.UpdatedAt = cutoff - 1_000
	currentRow := newTestHourlyUsageRow(cutoff+2_000, 120)
	currentRow.BucketStartHourUTC = cutoff + 2_000
	currentRow.TotalCostMicrosUSD = 0
	currentRow.UpdatedAt = cutoff + 2_000
	if err := seedHourlyUsageRows(
		store,
		[]tokenusage.HourlyUsageRow{historicalRow, directZeroRow, currentRow},
	); err != nil {
		t.Fatalf("seed rows: %v", err)
	}

	startedAt, err := store.EnsureCostBackfillStartedAt(context.Background(), cutoff)
	if err != nil {
		t.Fatalf("ensure cost backfill started-at: %v", err)
	}
	if startedAt != cutoff {
		t.Fatalf("expected started-at cutoff %d, got %d", cutoff, startedAt)
	}

	updatedCount, err := store.BackfillEstimatedCost(
		context.Background(),
		startedAt,
		func(row tokenusage.HourlyUsageRow) int64 {
			if row.BucketStartHourUTC == historicalRow.BucketStartHourUTC {
				return 123_000
			}
			return 456_000
		},
		tokenusage.CostBackfillOptions{},
	)
	if err != nil {
		t.Fatalf("backfill estimated cost: %v", err)
	}
	if updatedCount != 1 {
		t.Fatalf("expected 1 updated row, got %d", updatedCount)
	}

	var historicalCost int64
	if err := database.QueryRow(`SELECT total_cost_micros_usd FROM token_usage_hourly WHERE `+
		`bucket_start_hour_utc = ?`, historicalRow.BucketStartHourUTC).
		Scan(&historicalCost); err != nil {
		t.Fatalf("query historical row: %v", err)
	}
	if historicalCost != 123_000 {
		t.Fatalf("expected historical cost 123000, got %d", historicalCost)
	}

	var directZeroCost int64
	var directZeroSource string
	if err := database.QueryRow(`SELECT total_cost_micros_usd, cost_source FROM token_usage_hourly WHERE `+
		`bucket_start_hour_utc = ?`, directZeroRow.BucketStartHourUTC).
		Scan(&directZeroCost, &directZeroSource); err != nil {
		t.Fatalf("query direct-zero row: %v", err)
	}
	if directZeroCost != 0 {
		t.Fatalf("expected direct-zero row cost to remain 0, got %d", directZeroCost)
	}
	if directZeroSource != string(tokenusage.CostSourceDirect) {
		t.Fatalf("expected direct-zero row cost source %q, got %q", tokenusage.CostSourceDirect, directZeroSource)
	}

	var currentCost int64
	if err := database.QueryRow(`SELECT total_cost_micros_usd FROM token_usage_hourly WHERE `+
		`bucket_start_hour_utc = ?`, currentRow.BucketStartHourUTC).
		Scan(&currentCost); err != nil {
		t.Fatalf("query current row: %v", err)
	}
	if currentCost != 0 {
		t.Fatalf("expected current row cost to remain 0, got %d", currentCost)
	}
}

func newTestHourlyUsageRow(bucketStartHourUTC int64, totalTokens int64) tokenusage.HourlyUsageRow {
	return tokenusage.HourlyUsageRow{
		ProjectID:             "project-1",
		WorkspaceID:           "workspace-1",
		WorkspacePath:         "/tmp/workspace",
		AgentKind:             "claude",
		Model:                 "claude-opus-4-6",
		ModelNormalized:       "claude-opus-4-6",
		BucketStartHourUTC:    bucketStartHourUTC,
		InputTokens:           totalTokens,
		OutputTokens:          0,
		CachedInputTokens:     0,
		CachedWriteTokens:     0,
		ReasoningTokens:       0,
		TotalTokens:           totalTokens,
		EventCount:            1,
		SessionCount:          1,
		TurnCount:             0,
		ToolCallCount:         0,
		AttributionConfidence: "exact",
		ScannerSourceKind:     "jsonl",
		ScannerSourceID:       "/tmp/source.jsonl",
		IngestedAt:            bucketStartHourUTC,
		RunID:                 "daemon-claude",
		UpdatedAt:             bucketStartHourUTC,
	}
}

func TestCostBackfillCompleted_RequiresCurrentVersion(t *testing.T) {
	database, err := sqlite.Open(t.TempDir())
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	defer database.Close()
	if err := sqlite.Migrate(database); err != nil {
		t.Fatalf("migrate database: %v", err)
	}
	store := NewHourlyUsageStore(database)

	completed, err := store.CostBackfillCompleted(context.Background())
	if err != nil {
		t.Fatalf("CostBackfillCompleted: %v", err)
	}
	if completed {
		t.Fatal("expected backfill to be incomplete before any marker is set")
	}

	// A stale version must not satisfy the completion check so the backfill
	// re-runs when the version constant is bumped.
	if _, err := database.ExecContext(
		context.Background(),
		`INSERT INTO _metadata (key, value) VALUES (?, ?)`,
		hourlyUsageCostBackfillCompletedMetadataKey,
		"v1",
	); err != nil {
		t.Fatalf("set stale backfill marker: %v", err)
	}
	completed, err = store.CostBackfillCompleted(context.Background())
	if err != nil {
		t.Fatalf("CostBackfillCompleted: %v", err)
	}
	if completed {
		t.Fatal("expected stale backfill version not to satisfy completion")
	}

	if err := store.MarkCostBackfillCompleted(context.Background()); err != nil {
		t.Fatalf("MarkCostBackfillCompleted: %v", err)
	}
	completed, err = store.CostBackfillCompleted(context.Background())
	if err != nil {
		t.Fatalf("CostBackfillCompleted: %v", err)
	}
	if !completed {
		t.Fatal("expected current backfill version to satisfy completion")
	}
}

// seedHourlyUsageRows writes rows directly, bypassing merge logic, so tests
// can control every column.
func seedHourlyUsageRows(store *HourlyUsageStore, rows []tokenusage.HourlyUsageRow) error {
	tx, err := store.database.BeginTx(context.Background(), nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for _, row := range rows {
		if err := upsertHourlyUsageRow(context.Background(), tx, row); err != nil {
			return err
		}
	}
	return tx.Commit()
}
