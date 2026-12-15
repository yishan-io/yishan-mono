// Package store persists the writes the agent sandbox recorded in SQLite.
package store

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"yishan/apps/cli/internal/sandbox"
)

const (
	// maxAge is how long a recorded write is kept after it was last seen.
	maxAge = 30 * 24 * time.Hour
	// maxRows bounds the table; the writes seen longest ago go first.
	maxRows = 2000
	// maxListed bounds one listing.
	maxListed = 500
)

// Writes persists recorded writes.
type Writes struct {
	database *sql.DB
}

// NewWrites creates a store backed by database.
func NewWrites(database *sql.DB) *Writes {
	return &Writes{database: database}
}

// Add merges writes into the ones of the same chat or run, folder and
// program, then drops the old ones. A dismissed write stays dismissed.
func (store *Writes) Add(ctx context.Context, writes []sandbox.Write) error {
	tx, err := store.database.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin sandbox writes: %w", err)
	}
	defer tx.Rollback()
	for _, write := range writes {
		if _, err := tx.ExecContext(ctx, `INSERT INTO sandbox_writes (session_id, folder, program, blocked,
			owner_kind, workspace_id, project_id, title, path, count, last_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT (session_id, folder, program, blocked) DO UPDATE SET
				path = excluded.path, count = count + excluded.count, last_at = excluded.last_at`,
			write.SessionID, write.Folder, write.Program, write.Blocked, write.OwnerKind, write.WorkspaceID,
			write.ProjectID, write.Title, write.Path, write.Count, write.LastAt.UnixMilli()); err != nil {
			return fmt.Errorf("save sandbox write: %w", err)
		}
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM sandbox_writes WHERE last_at < ? OR rowid NOT IN
		(SELECT rowid FROM sandbox_writes ORDER BY last_at DESC LIMIT ?)`,
		time.Now().Add(-maxAge).UnixMilli(), maxRows); err != nil {
		return fmt.Errorf("drop old sandbox writes: %w", err)
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit sandbox writes: %w", err)
	}
	return nil
}

// List returns the writes of a project, of a session or all, latest first.
func (store *Writes) List(ctx context.Context, params sandbox.ListWritesParams) ([]sandbox.Write, error) {
	rows, err := store.database.QueryContext(ctx, `SELECT session_id, folder, program, blocked, dismissed,
		owner_kind, workspace_id, project_id, title, path, count, last_at FROM sandbox_writes
		WHERE (? = '' OR project_id = ?) AND (? = '' OR session_id = ?) AND last_at >= ?
		ORDER BY last_at DESC, folder, program LIMIT ?`,
		params.ProjectID, params.ProjectID, params.SessionID, params.SessionID,
		time.Now().Add(-maxAge).UnixMilli(), maxListed)
	if err != nil {
		return nil, fmt.Errorf("list sandbox writes: %w", err)
	}
	defer rows.Close()
	writes := make([]sandbox.Write, 0)
	for rows.Next() {
		var write sandbox.Write
		var lastAt int64
		if err := rows.Scan(&write.SessionID, &write.Folder, &write.Program, &write.Blocked, &write.Dismissed,
			&write.OwnerKind, &write.WorkspaceID, &write.ProjectID, &write.Title, &write.Path, &write.Count,
			&lastAt); err != nil {
			return nil, fmt.Errorf("scan sandbox write: %w", err)
		}
		write.LastAt = time.UnixMilli(lastAt).UTC()
		writes = append(writes, write)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate sandbox writes: %w", err)
	}
	return writes, nil
}

// Clear deletes the writes of a project, or all without one.
func (store *Writes) Clear(ctx context.Context, projectID string) error {
	if _, err := store.database.ExecContext(ctx,
		`DELETE FROM sandbox_writes WHERE ? = '' OR project_id = ?`, projectID, projectID); err != nil {
		return fmt.Errorf("clear sandbox writes: %w", err)
	}
	return nil
}

// Dismiss marks the blocked writes of a session into folder as seen.
func (store *Writes) Dismiss(ctx context.Context, sessionID, folder string) error {
	if _, err := store.database.ExecContext(ctx,
		`UPDATE sandbox_writes SET dismissed = 1 WHERE session_id = ? AND folder = ? AND blocked = 1`,
		sessionID, folder); err != nil {
		return fmt.Errorf("dismiss sandbox write: %w", err)
	}
	return nil
}
