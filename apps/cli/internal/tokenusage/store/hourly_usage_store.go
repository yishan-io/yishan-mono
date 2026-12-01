package store

import (
	"context"
	"database/sql"
	"fmt"
	"sort"
	"time"

	"yishan/apps/cli/internal/tokenusage"
)

// hourlyUsageColumns lists the token_usage_hourly columns in scan order.
const hourlyUsageColumns = `project_id, workspace_id, workspace_path, organization_id,
	agent_kind, model, model_normalized, bucket_start_hour_utc, input_tokens, output_tokens,
	cached_input_tokens, cached_write_tokens, reasoning_tokens, total_tokens, total_cost_micros_usd,
	cost_source, event_count, session_count, turn_count, tool_call_count, attribution_confidence,
	scanner_source_kind, scanner_source_id, ingested_at, run_id, updated_at`

// HourlyUsageStore persists hourly usage in the daemon's local SQLite database.
type HourlyUsageStore struct {
	database *sql.DB
}

// NewHourlyUsageStore creates the SQLite-backed hourly usage store.
func NewHourlyUsageStore(database *sql.DB) *HourlyUsageStore {
	return &HourlyUsageStore{database: database}
}

// ReplaceAgentHourlyRows merges scanned rows into the stored rows (keeping the
// better row per key), fills missing organizations, and prunes expired rows.
func (s *HourlyUsageStore) ReplaceAgentHourlyRows(
	ctx context.Context,
	agentKind string,
	rows []tokenusage.HourlyUsageRow,
) error {
	tx, err := s.database.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin usage row replacement: %w", err)
	}
	defer tx.Rollback()

	existingRows, err := listAgentHourlyRows(ctx, tx, agentKind)
	if err != nil {
		return err
	}
	existingByKey := make(map[string]tokenusage.HourlyUsageRow, len(existingRows))
	for _, existingRow := range existingRows {
		existingByKey[HourlyUsageRowKey(existingRow)] = existingRow
	}
	for _, scannedRow := range AggregateScannedHourlyUsageRows(rows) {
		key := HourlyUsageRowKey(scannedRow)
		existingRow, hasExisting := existingByKey[key]
		mergedRow := MergeHourlyUsageRow(existingRow, hasExisting, scannedRow)
		if err := upsertHourlyUsageRow(ctx, tx, mergedRow); err != nil {
			return err
		}
		existingByKey[key] = mergedRow
	}
	if err := fillMissingHourlyUsageOrganizations(ctx, tx); err != nil {
		return err
	}
	if err := pruneExpiredHourlyUsageRows(ctx, tx, time.Now().UTC()); err != nil {
		return err
	}
	return tx.Commit()
}

func listAgentHourlyRows(ctx context.Context, tx *sql.Tx, agentKind string) ([]tokenusage.HourlyUsageRow, error) {
	rows, err := tx.QueryContext(ctx, `SELECT `+hourlyUsageColumns+
		` FROM token_usage_hourly WHERE agent_kind = ?`, agentKind)
	if err != nil {
		return nil, fmt.Errorf("query agent usage rows: %w", err)
	}
	defer rows.Close()
	return scanHourlyUsageRows(rows)
}

func scanHourlyUsageRows(rows *sql.Rows) ([]tokenusage.HourlyUsageRow, error) {
	out := make([]tokenusage.HourlyUsageRow, 0)
	for rows.Next() {
		var row tokenusage.HourlyUsageRow
		if err := rows.Scan(
			&row.ProjectID,
			&row.WorkspaceID,
			&row.WorkspacePath,
			&row.OrganizationID,
			&row.AgentKind,
			&row.Model,
			&row.ModelNormalized,
			&row.BucketStartHourUTC,
			&row.InputTokens,
			&row.OutputTokens,
			&row.CachedInputTokens,
			&row.CachedWriteTokens,
			&row.ReasoningTokens,
			&row.TotalTokens,
			&row.TotalCostMicrosUSD,
			&row.CostSource,
			&row.EventCount,
			&row.SessionCount,
			&row.TurnCount,
			&row.ToolCallCount,
			&row.AttributionConfidence,
			&row.ScannerSourceKind,
			&row.ScannerSourceID,
			&row.IngestedAt,
			&row.RunID,
			&row.UpdatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan usage row: %w", err)
		}
		out = append(out, row)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate usage rows: %w", err)
	}
	sort.Slice(out, func(left int, right int) bool {
		return CompareHourlyUsageRows(out[left], out[right]) < 0
	})
	return out, nil
}

func upsertHourlyUsageRow(ctx context.Context, tx *sql.Tx, row tokenusage.HourlyUsageRow) error {
	if row.CostSource == "" {
		row.CostSource = tokenusage.CostSourceUnknown
	}
	_, err := tx.ExecContext(
		ctx,
		`INSERT INTO token_usage_hourly (
		project_id, workspace_id, workspace_path, organization_id, agent_kind, model, model_normalized,
		bucket_start_hour_utc, input_tokens, output_tokens, cached_input_tokens, cached_write_tokens,
		reasoning_tokens, total_tokens, total_cost_micros_usd, cost_source, event_count, session_count, turn_count,
		tool_call_count, attribution_confidence, scanner_source_kind, scanner_source_id, ingested_at,
		run_id, updated_at
	) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
	ON CONFLICT(project_id, workspace_id, agent_kind, model_normalized, bucket_start_hour_utc) DO UPDATE SET
		workspace_path = excluded.workspace_path,
		organization_id = CASE WHEN excluded.organization_id = '' THEN token_usage_hourly.organization_id ELSE `+
			`excluded.organization_id END,
		model = excluded.model,
		input_tokens = excluded.input_tokens, output_tokens = excluded.output_tokens,
		cached_input_tokens = excluded.cached_input_tokens, cached_write_tokens = excluded.cached_write_tokens,
		reasoning_tokens = excluded.reasoning_tokens, total_tokens = excluded.total_tokens,
		total_cost_micros_usd = excluded.total_cost_micros_usd, cost_source = excluded.cost_source, event_count = `+
			`excluded.event_count,
		session_count = excluded.session_count, turn_count = excluded.turn_count, tool_call_count = `+
			`excluded.tool_call_count,
		attribution_confidence = excluded.attribution_confidence, scanner_source_kind = excluded.scanner_source_kind,
		scanner_source_id = excluded.scanner_source_id, ingested_at = excluded.ingested_at, run_id = excluded.run_id,
		updated_at = excluded.updated_at`,
		row.ProjectID,
		row.WorkspaceID,
		row.WorkspacePath,
		row.OrganizationID,
		row.AgentKind,
		row.Model,
		row.ModelNormalized,
		row.BucketStartHourUTC,
		row.InputTokens,
		row.OutputTokens,
		row.CachedInputTokens,
		row.CachedWriteTokens,
		row.ReasoningTokens,
		row.TotalTokens,
		row.TotalCostMicrosUSD,
		normalizedCostSource(row.CostSource),
		row.EventCount,
		row.SessionCount,
		row.TurnCount,
		row.ToolCallCount,
		row.AttributionConfidence,
		row.ScannerSourceKind,
		row.ScannerSourceID,
		row.IngestedAt,
		row.RunID,
		row.UpdatedAt,
	)
	if err != nil {
		return fmt.Errorf("upsert usage row: %w", err)
	}
	return nil
}

// pruneExpiredHourlyUsageRows deletes every row older than the retention
// window.
func pruneExpiredHourlyUsageRows(ctx context.Context, tx *sql.Tx, now time.Time) error {
	retentionCutoff := now.Add(-tokenusage.HourlyUsageRetentionWindow).UnixMilli()
	if _, err := tx.ExecContext(ctx, `DELETE FROM token_usage_hourly WHERE bucket_start_hour_utc < ?`,
		retentionCutoff); err != nil {
		return fmt.Errorf("prune expired usage rows: %w", err)
	}
	return nil
}

func boolToInteger(value bool) int {
	if value {
		return 1
	}
	return 0
}
