package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"
)

// Marks stores how far extraction has read each source: a source kind (a ys
// session, a Claude session, a task outcome), a key within it and a mark,
// such as the last transcript entry read.
type Marks struct {
	db *sql.DB
}

const marksTableCreate = `CREATE TABLE IF NOT EXISTS memory_extraction_marks (
	source TEXT NOT NULL,
	key TEXT NOT NULL,
	mark TEXT NOT NULL,
	updated_at INTEGER NOT NULL,
	PRIMARY KEY (source, key)
)`

// NewMarks creates the marks table in db when it is missing.
func NewMarks(db *sql.DB) (*Marks, error) {
	if _, err := db.Exec(marksTableCreate); err != nil {
		return nil, fmt.Errorf("create memory extraction marks table: %w", err)
	}
	return &Marks{db: db}, nil
}

// Get returns the mark of source and key, or "" when none was set.
func (m *Marks) Get(ctx context.Context, source, key string) (string, error) {
	var mark string
	err := m.db.QueryRowContext(ctx,
		`SELECT mark FROM memory_extraction_marks WHERE source = ? AND key = ?`, source, key).Scan(&mark)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	if err != nil {
		return "", fmt.Errorf("read extraction mark %s/%s: %w", source, key, err)
	}
	return mark, nil
}

// Set stores the mark of source and key.
func (m *Marks) Set(ctx context.Context, source, key, mark string, at time.Time) error {
	_, err := m.db.ExecContext(ctx, `INSERT INTO memory_extraction_marks (source, key, mark, updated_at)
		VALUES (?, ?, ?, ?) ON CONFLICT (source, key) DO UPDATE SET mark = excluded.mark,
		updated_at = excluded.updated_at`, source, key, mark, at.UnixMilli())
	if err != nil {
		return fmt.Errorf("write extraction mark %s/%s: %w", source, key, err)
	}
	return nil
}

// Rekey moves the marks of key from to key to, replacing marks to had.
func (m *Marks) Rekey(ctx context.Context, from, to string) error {
	_, err := m.db.ExecContext(ctx, `UPDATE OR REPLACE memory_extraction_marks SET key = ? WHERE key = ?`, to, from)
	if err != nil {
		return fmt.Errorf("rekey extraction marks of %s: %w", from, err)
	}
	return nil
}
