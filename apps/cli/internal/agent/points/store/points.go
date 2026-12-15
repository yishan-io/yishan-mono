// Package store persists conversation points in the daemon database.
package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"yishan/apps/cli/internal/agent/points"
)

// Points persists the points of chats and how far each chat was read.
type Points struct{ database *sql.DB }

// NewPoints creates the store over a migrated database.
func NewPoints(database *sql.DB) *Points { return &Points{database: database} }

const pointColumns = `id, session_id, title, state, summary, ref, message_id, quote, dismissed_at,
	created_at, updated_at`

// List returns a chat's points, oldest first.
func (store *Points) List(ctx context.Context, sessionID string) ([]points.Point, error) {
	rows, err := store.database.QueryContext(ctx, `SELECT `+pointColumns+` FROM conversation_points
		WHERE session_id = ? ORDER BY created_at, rowid`, sessionID)
	if err != nil {
		return nil, fmt.Errorf("list points: %w", err)
	}
	defer rows.Close()
	list := make([]points.Point, 0)
	for rows.Next() {
		point, err := scanPoint(rows)
		if err != nil {
			return nil, err
		}
		list = append(list, point)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate points: %w", err)
	}
	return list, nil
}

// Get returns one point.
func (store *Points) Get(ctx context.Context, id string) (points.Point, error) {
	point, err := scanPoint(store.database.QueryRowContext(ctx,
		`SELECT `+pointColumns+` FROM conversation_points WHERE id = ?`, id))
	if errors.Is(err, sql.ErrNoRows) {
		return points.Point{}, fmt.Errorf("get point %q: %w", id, points.ErrNotFound)
	}
	return point, err
}

// SetDismissed dismisses a point at a time, or shows it again with 0.
func (store *Points) SetDismissed(ctx context.Context, id string, at int64) error {
	result, err := store.database.ExecContext(ctx,
		`UPDATE conversation_points SET dismissed_at = ? WHERE id = ?`, at, id)
	if err != nil {
		return fmt.Errorf("dismiss point: %w", err)
	}
	if n, _ := result.RowsAffected(); n == 0 {
		return fmt.Errorf("dismiss point %q: %w", id, points.ErrNotFound)
	}
	return nil
}

// Apply saves one update of a chat's list in one transaction: the points
// created or changed, the points merged into others, and the chat's new mark.
func (store *Points) Apply(ctx context.Context, chat points.Chat, change points.Change) error {
	tx, err := store.database.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin points update: %w", err)
	}
	defer func() { _ = tx.Rollback() }()
	for _, point := range change.Saved {
		if _, err := tx.ExecContext(ctx, `INSERT INTO conversation_points (id, session_id, workspace_id, title,
			state, summary, ref, message_id, quote, dismissed_at, created_at, updated_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT(id) DO UPDATE SET title = excluded.title, state = excluded.state,
			summary = excluded.summary, ref = excluded.ref, message_id = excluded.message_id,
			quote = excluded.quote, dismissed_at = excluded.dismissed_at, updated_at = excluded.updated_at`,
			point.ID, chat.SessionID, chat.WorkspaceID, point.Title, point.State, point.Summary, point.Ref,
			point.MessageID, point.Quote, point.DismissedAt, point.CreatedAt, point.UpdatedAt); err != nil {
			return fmt.Errorf("save point: %w", err)
		}
	}
	for _, id := range change.Removed {
		if _, err := tx.ExecContext(ctx, `DELETE FROM conversation_points WHERE id = ? AND session_id = ?`,
			id, chat.SessionID); err != nil {
			return fmt.Errorf("remove point: %w", err)
		}
	}
	if err := saveChat(ctx, tx, chat); err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit points update: %w", err)
	}
	return nil
}

// Chat returns how a chat is read; false for a chat never seen.
func (store *Points) Chat(ctx context.Context, sessionID string) (points.Chat, bool, error) {
	var chat points.Chat
	err := store.database.QueryRowContext(ctx, `SELECT session_id, workspace_id, agent, transcript_path, mark,
		read_at FROM conversation_point_chats WHERE session_id = ?`, sessionID).
		Scan(&chat.SessionID, &chat.WorkspaceID, &chat.Agent, &chat.TranscriptPath, &chat.Mark, &chat.ReadAt)
	if errors.Is(err, sql.ErrNoRows) {
		return points.Chat{}, false, nil
	}
	if err != nil {
		return points.Chat{}, false, fmt.Errorf("get points chat: %w", err)
	}
	return chat, true, nil
}

// SaveChat records how a chat is read and how far.
func (store *Points) SaveChat(ctx context.Context, chat points.Chat) error {
	return saveChat(ctx, store.database, chat)
}

type execer interface {
	ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error)
}

func saveChat(ctx context.Context, db execer, chat points.Chat) error {
	if _, err := db.ExecContext(ctx, `INSERT INTO conversation_point_chats (session_id, workspace_id, agent,
		transcript_path, mark, read_at) VALUES (?, ?, ?, ?, ?, ?)
		ON CONFLICT(session_id) DO UPDATE SET workspace_id = excluded.workspace_id, agent = excluded.agent,
		transcript_path = excluded.transcript_path, mark = excluded.mark, read_at = excluded.read_at`,
		chat.SessionID, chat.WorkspaceID, chat.Agent, chat.TranscriptPath, chat.Mark, chat.ReadAt); err != nil {
		return fmt.Errorf("save points chat: %w", err)
	}
	return nil
}

// DeleteWorkspace removes the lists of a closed workspace's chats.
func (store *Points) DeleteWorkspace(ctx context.Context, workspaceID string) error {
	tx, err := store.database.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin points delete: %w", err)
	}
	defer func() { _ = tx.Rollback() }()
	for _, table := range []string{"conversation_points", "conversation_point_chats"} {
		if _, err := tx.ExecContext(ctx, `DELETE FROM `+table+` WHERE workspace_id = ?`, workspaceID); err != nil {
			return fmt.Errorf("delete workspace points: %w", err)
		}
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit points delete: %w", err)
	}
	return nil
}

func scanPoint(scanner interface{ Scan(...any) error }) (points.Point, error) {
	var point points.Point
	err := scanner.Scan(&point.ID, &point.SessionID, &point.Title, &point.State, &point.Summary, &point.Ref,
		&point.MessageID, &point.Quote, &point.DismissedAt, &point.CreatedAt, &point.UpdatedAt)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return points.Point{}, fmt.Errorf("scan point: %w", err)
	}
	return point, err
}
