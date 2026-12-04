package store

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"yishan/apps/cli/internal/tokenusage"
)

// MessageUsage is the token usage of one assistant message, reported by the
// agent that ran it. Row holds the message's own counts in its hour; its
// SessionCount is set here.
type MessageUsage struct {
	SessionID string
	EntryID   string
	Row       tokenusage.HourlyUsageRow
}

// RecordMessages adds each message's usage to its hour, once: a session
// entry recorded before changes nothing. The first message of a session in an
// hour also counts the session. All messages go in one transaction.
func (s *Usage) RecordMessages(ctx context.Context, messages []MessageUsage) error {
	if len(messages) == 0 {
		return nil
	}
	tx, err := s.database.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin message usage: %w", err)
	}
	defer tx.Rollback()
	for _, message := range messages {
		if err := recordMessage(ctx, tx, message); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func recordMessage(ctx context.Context, tx *sql.Tx, message MessageUsage) error {
	isNew, isFirstInHour, err := claimMessage(ctx, tx, message)
	if err != nil || !isNew {
		return err
	}
	row := message.Row
	row.SessionCount = 0
	if isFirstInHour {
		row.SessionCount = 1
	}
	return addHourlyUsageRow(ctx, tx, row)
}

func claimMessage(ctx context.Context, tx *sql.Tx, message MessageUsage) (isNew, isFirstInHour bool, err error) {
	bucket := message.Row.BucketStartHourUTC
	var earlier int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM token_usage_messages
		WHERE session_id = ? AND bucket_start_hour_utc = ?`, message.SessionID, bucket).Scan(&earlier); err != nil {
		return false, false, fmt.Errorf("count session messages in hour: %w", err)
	}
	result, err := tx.ExecContext(ctx, `INSERT OR IGNORE INTO token_usage_messages
		(session_id, entry_id, bucket_start_hour_utc) VALUES (?, ?, ?)`, message.SessionID, message.EntryID, bucket)
	if err != nil {
		return false, false, fmt.Errorf("claim message usage: %w", err)
	}
	inserted, err := result.RowsAffected()
	if err != nil {
		return false, false, fmt.Errorf("claim message usage: %w", err)
	}
	return inserted == 1, earlier == 0, nil
}

// addHourlyUsageRow adds row's counts to its hour's row. The cost source stays
// direct only while every added cost is direct.
func addHourlyUsageRow(ctx context.Context, tx *sql.Tx, row tokenusage.HourlyUsageRow) error {
	_, err := tx.ExecContext(ctx, `INSERT INTO token_usage_hourly (`+hourlyUsageColumns+`)
	VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
	ON CONFLICT(project_id, workspace_id, agent_kind, model_normalized, bucket_start_hour_utc) DO UPDATE SET
		workspace_path = excluded.workspace_path,
		organization_id = CASE WHEN excluded.organization_id = '' THEN token_usage_hourly.organization_id `+
		`ELSE excluded.organization_id END,
		input_tokens = input_tokens + excluded.input_tokens,
		output_tokens = output_tokens + excluded.output_tokens,
		cached_input_tokens = cached_input_tokens + excluded.cached_input_tokens,
		cached_write_tokens = cached_write_tokens + excluded.cached_write_tokens,
		reasoning_tokens = reasoning_tokens + excluded.reasoning_tokens,
		total_tokens = total_tokens + excluded.total_tokens,
		total_cost_micros_usd = total_cost_micros_usd + excluded.total_cost_micros_usd,
		cost_source = CASE WHEN cost_source = excluded.cost_source THEN cost_source ELSE ? END,
		event_count = event_count + excluded.event_count,
		session_count = session_count + excluded.session_count,
		turn_count = turn_count + excluded.turn_count,
		tool_call_count = tool_call_count + excluded.tool_call_count,
		ingested_at = excluded.ingested_at,
		updated_at = excluded.updated_at`,
		append(hourlyUsageValues(row), tokenusage.CostSourceUnknown)...)
	if err != nil {
		return fmt.Errorf("add message usage to its hour: %w", err)
	}
	return nil
}

// PruneMessages forgets the messages older than the retention window; their
// hours are pruned with the hourly rows.
func (s *Usage) PruneMessages(ctx context.Context, now time.Time) error {
	cutoff := now.Add(-tokenusage.RetentionWindow).UnixMilli()
	if _, err := s.database.ExecContext(ctx, `DELETE FROM token_usage_messages WHERE bucket_start_hour_utc < ?`,
		cutoff); err != nil {
		return fmt.Errorf("prune expired message usage: %w", err)
	}
	return nil
}
