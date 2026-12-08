// Package store persists memory data that is not a cache of files: the
// history of changes to entry files, kept in memory.db beside the index.
package store

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"
)

// Op names one kind of change to an entry file.
type Op string

const (
	OpCreate    Op = "create"
	OpUpdate    Op = "update"
	OpSupersede Op = "supersede"
	OpDelete    Op = "delete"
	// OpUndo restores the content an earlier change replaced.
	OpUndo Op = "undo"
)

// Change is one recorded change to an entry file. Before and After hold the
// whole file; an empty value means the file did not exist (an entry file is
// never empty).
type Change struct {
	ID        int64
	BatchID   string
	At        time.Time
	Actor     string
	Op        Op
	Scope     string
	ProjectID string
	Dir       string
	Slug      string
	Before    string
	After     string
	// Undoes is the change an undo reverted; UndoneBy the undo that reverted
	// this change. Zero means none.
	Undoes   int64
	UndoneBy int64
}

// HistoryFilter selects changes of one memory directory, newest first.
// BeforeID pages back: only changes with a smaller id match. A Limit of zero
// or less returns every change.
type HistoryFilter struct {
	Dir      string
	BeforeID int64
	Limit    int
}

// historyColumns are the columns a change is read from; the org_id column of
// older versions is written empty.
const historyColumns = `id, batch_id, at, actor, op, scope, project_id, dir, slug, before, after, ` +
	`undoes, undone_by`

var historyTableCreates = []string{
	`CREATE TABLE IF NOT EXISTS memory_history (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		batch_id TEXT NOT NULL,
		at INTEGER NOT NULL,
		actor TEXT NOT NULL,
		op TEXT NOT NULL,
		scope TEXT NOT NULL,
		org_id TEXT NOT NULL DEFAULT '',
		project_id TEXT NOT NULL DEFAULT '',
		dir TEXT NOT NULL,
		slug TEXT NOT NULL,
		before TEXT NOT NULL DEFAULT '',
		after TEXT NOT NULL DEFAULT '',
		undoes INTEGER NOT NULL DEFAULT 0,
		undone_by INTEGER NOT NULL DEFAULT 0
	)`,
	`CREATE INDEX IF NOT EXISTS idx_memory_history_dir ON memory_history(dir, id)`,
	`CREATE INDEX IF NOT EXISTS idx_memory_history_batch ON memory_history(batch_id)`,
}

// History stores the change history.
type History struct {
	db *sql.DB
}

// NewHistory creates the history table in db when it is missing.
func NewHistory(db *sql.DB) (*History, error) {
	for _, stmt := range historyTableCreates {
		if _, err := db.Exec(stmt); err != nil {
			return nil, fmt.Errorf("create memory history table: %w", err)
		}
	}
	return &History{db: db}, nil
}

// Record stores one change and returns its id.
func (h *History) Record(ctx context.Context, c Change) (int64, error) {
	result, err := h.db.ExecContext(ctx, `INSERT INTO memory_history (org_id, `+
		strings.TrimPrefix(historyColumns, "id, ")+`) VALUES ('', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		c.BatchID, c.At.UnixMilli(), c.Actor, string(c.Op), c.Scope, c.ProjectID, c.Dir, c.Slug,
		c.Before, c.After, c.Undoes, c.UndoneBy)
	if err != nil {
		return 0, fmt.Errorf("record memory change: %w", err)
	}
	return result.LastInsertId()
}

// MarkUndone records that undoID reverted the change id.
func (h *History) MarkUndone(ctx context.Context, id int64, undoID int64) error {
	if _, err := h.db.ExecContext(ctx, `UPDATE memory_history SET undone_by = ? WHERE id = ?`, undoID, id); err != nil {
		return fmt.Errorf("mark memory change %d undone: %w", id, err)
	}
	return nil
}

// Batch returns the changes of one batch in the order they were made.
func (h *History) Batch(ctx context.Context, batchID string) ([]Change, error) {
	return h.query(ctx, `SELECT `+historyColumns+` FROM memory_history WHERE batch_id = ? ORDER BY id`, batchID)
}

// List returns the changes f selects, newest first.
func (h *History) List(ctx context.Context, f HistoryFilter) ([]Change, error) {
	beforeID, limit := f.BeforeID, f.Limit
	if beforeID <= 0 {
		beforeID = 1<<63 - 1
	}
	if limit <= 0 {
		limit = -1 // SQLite: no limit
	}
	return h.query(ctx, `SELECT `+historyColumns+` FROM memory_history WHERE dir = ? AND id < ?
		ORDER BY id DESC LIMIT ?`, f.Dir, beforeID, limit)
}

func (h *History) query(ctx context.Context, stmt string, args ...any) ([]Change, error) {
	rows, err := h.db.QueryContext(ctx, stmt, args...)
	if err != nil {
		return nil, fmt.Errorf("read memory history: %w", err)
	}
	defer rows.Close()
	var changes []Change
	for rows.Next() {
		var c Change
		var at int64
		var op string
		if err := rows.Scan(&c.ID, &c.BatchID, &at, &c.Actor, &op, &c.Scope, &c.ProjectID, &c.Dir,
			&c.Slug, &c.Before, &c.After, &c.Undoes, &c.UndoneBy); err != nil {
			return nil, fmt.Errorf("read memory change: %w", err)
		}
		c.At, c.Op = time.UnixMilli(at), Op(op)
		changes = append(changes, c)
	}
	return changes, rows.Err()
}

// LatestID returns the id of dir's newest change not made by one of the
// excluded actors, or 0 when there is none.
func (h *History) LatestID(ctx context.Context, dir string, exclude ...string) (int64, error) {
	query := `SELECT MAX(id) FROM memory_history WHERE dir = ?`
	args := []any{dir}
	if len(exclude) > 0 {
		query += ` AND actor NOT IN (?` + strings.Repeat(`, ?`, len(exclude)-1) + `)`
		for _, actor := range exclude {
			args = append(args, actor)
		}
	}
	var id sql.NullInt64
	if err := h.db.QueryRowContext(ctx, query, args...).Scan(&id); err != nil {
		return 0, fmt.Errorf("read latest memory change of %s: %w", dir, err)
	}
	return id.Int64, nil
}

// Prune deletes the changes recorded before before and returns how many.
func (h *History) Prune(ctx context.Context, before time.Time) (int64, error) {
	result, err := h.db.ExecContext(ctx, `DELETE FROM memory_history WHERE at < ?`, before.UnixMilli())
	if err != nil {
		return 0, fmt.Errorf("prune memory history: %w", err)
	}
	return result.RowsAffected()
}

// MoveDir points the changes recorded for the directory from at the
// directory to, after its entries moved there.
func (h *History) MoveDir(ctx context.Context, from, to string) error {
	if _, err := h.db.ExecContext(ctx, `UPDATE memory_history SET dir = ? WHERE dir = ?`, to, from); err != nil {
		return fmt.Errorf("move memory history of %s: %w", from, err)
	}
	return nil
}
