package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strconv"
)

const hourlyUsageLastScanMetadataPrefix = "token_usage_last_scan_at:"

// LastAgentScanAt returns the start time (unix ms) of the agent's last
// successful scan, or 0 when none is recorded.
func (s *HourlyUsageStore) LastAgentScanAt(ctx context.Context, agentKind string) (int64, error) {
	var raw string
	err := s.database.QueryRowContext(ctx, `SELECT value FROM _metadata WHERE key = ?`,
		hourlyUsageLastScanMetadataPrefix+agentKind).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, nil
	}
	if err != nil {
		return 0, fmt.Errorf("query last usage scan time: %w", err)
	}
	startedAt, err := strconv.ParseInt(raw, 10, 64)
	if err != nil {
		return 0, fmt.Errorf("parse last usage scan time: %w", err)
	}
	return startedAt, nil
}

// SetLastAgentScanAt records the start time of the agent's last successful scan.
func (s *HourlyUsageStore) SetLastAgentScanAt(ctx context.Context, agentKind string, startedAt int64) error {
	if _, err := s.database.ExecContext(ctx, `INSERT INTO _metadata (key, value) VALUES (?, ?)
		ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
		hourlyUsageLastScanMetadataPrefix+agentKind, strconv.FormatInt(startedAt, 10)); err != nil {
		return fmt.Errorf("record last usage scan time: %w", err)
	}
	return nil
}
