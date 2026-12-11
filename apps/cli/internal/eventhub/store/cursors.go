package store

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"yishan/apps/cli/internal/eventhub"
)

type sqlExecer interface {
	ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error)
}

// AdvanceCursor moves a source cursor from expected to next and reports
// whether it did; it fails when another writer moved it first. An empty
// expected creates the cursor only if it is missing.
func (store *Hub) AdvanceCursor(
	ctx context.Context,
	source, key, expected, next string,
	at time.Time,
) (bool, error) {
	query, arguments := `UPDATE hub_cursors SET value = ?, updated_at = ? WHERE source = ? AND key = ? AND value = ?`,
		[]any{next, eventhub.FormatTime(at), source, key, expected}
	if expected == "" {
		query = `INSERT OR IGNORE INTO hub_cursors (value, updated_at, source, key) VALUES (?, ?, ?, ?)`
		arguments = arguments[:4]
	}
	result, err := store.database.ExecContext(ctx, query, arguments...)
	if err != nil {
		return false, fmt.Errorf("advance %s cursor %q: %w", source, key, err)
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return false, fmt.Errorf("read advanced %s cursor %q: %w", source, key, err)
	}
	return affected > 0, nil
}

func setCursor(ctx context.Context, exec sqlExecer, source, key, value, at string) error {
	if value == "" {
		return nil
	}
	if _, err := exec.ExecContext(ctx, `INSERT INTO hub_cursors (source, key, value, updated_at)
		VALUES (?, ?, ?, ?)
		ON CONFLICT (source, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
		source, key, value, at); err != nil {
		return fmt.Errorf("set %s cursor %q: %w", source, key, err)
	}
	return nil
}
