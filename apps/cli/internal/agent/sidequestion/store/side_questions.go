// Package store persists side questions in the daemon database.
package store

import (
	"context"
	"database/sql"
	"fmt"

	"yishan/apps/cli/internal/agent/sidequestion"
)

// SideQuestions persists side questions and their exchanges.
type SideQuestions struct{ database *sql.DB }

// NewSideQuestions creates the store over a migrated database.
func NewSideQuestions(database *sql.DB) *SideQuestions { return &SideQuestions{database: database} }

const selectItems = `SELECT q.id, q.session_id, q.quote_text, q.quote_message_id, q.created_at,
	e.id, e.question, e.answer, e.state, e.failure, e.error_message, e.asked_at, e.finished_at
	FROM side_questions q JOIN side_question_exchanges e ON e.side_question_id = q.id `

// List returns a chat's side questions, newest first.
func (store *SideQuestions) List(ctx context.Context, sessionID string) ([]sidequestion.Item, error) {
	return store.query(ctx, selectItems+`WHERE q.session_id = ? ORDER BY q.created_at DESC, q.id, e.rowid`, sessionID)
}

// Get returns one side question.
func (store *SideQuestions) Get(ctx context.Context, id string) (sidequestion.Item, error) {
	items, err := store.query(ctx, selectItems+`WHERE q.id = ? ORDER BY e.rowid`, id)
	if err != nil {
		return sidequestion.Item{}, err
	}
	if len(items) == 0 {
		return sidequestion.Item{}, fmt.Errorf("get side question %q: %w", id, sidequestion.ErrNotFound)
	}
	return items[0], nil
}

// query reads rows sorted by item and groups them.
func (store *SideQuestions) query(ctx context.Context, query, argument string) ([]sidequestion.Item, error) {
	rows, err := store.database.QueryContext(ctx, query, argument)
	if err != nil {
		return nil, fmt.Errorf("list side questions: %w", err)
	}
	defer rows.Close()
	items := make([]sidequestion.Item, 0)
	for rows.Next() {
		var item sidequestion.Item
		var exchange sidequestion.Exchange
		var quoteText, quoteMessageID sql.NullString
		if err := rows.Scan(&item.ID, &item.SessionID, &quoteText, &quoteMessageID, &item.CreatedAt,
			&exchange.ID, &exchange.Question, &exchange.Answer, &exchange.State, &exchange.Failure,
			&exchange.ErrorMessage, &exchange.AskedAt, &exchange.FinishedAt); err != nil {
			return nil, fmt.Errorf("scan side question: %w", err)
		}
		if quoteText.Valid {
			item.Quote = &sidequestion.Quote{Text: quoteText.String, MessageID: quoteMessageID.String}
		}
		if len(items) == 0 || items[len(items)-1].ID != item.ID {
			items = append(items, item)
		}
		last := &items[len(items)-1]
		last.Exchanges = append(last.Exchanges, exchange)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate side questions: %w", err)
	}
	return items, nil
}

// Create inserts a side question with its exchanges.
func (store *SideQuestions) Create(ctx context.Context, item sidequestion.Item, workspaceID string) error {
	tx, err := store.database.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin side question: %w", err)
	}
	defer tx.Rollback()
	var quoteText, quoteMessageID sql.NullString
	if item.Quote != nil {
		quoteText = sql.NullString{String: item.Quote.Text, Valid: true}
		quoteMessageID = sql.NullString{String: item.Quote.MessageID, Valid: item.Quote.MessageID != ""}
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO side_questions (id, session_id, workspace_id, quote_text,
		quote_message_id, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
		item.ID, item.SessionID, workspaceID, quoteText, quoteMessageID, item.CreatedAt); err != nil {
		return fmt.Errorf("insert side question: %w", err)
	}
	for _, exchange := range item.Exchanges {
		if err := insertExchange(ctx, tx, item.ID, exchange); err != nil {
			return err
		}
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit side question: %w", err)
	}
	return nil
}

// AddExchange appends a follow-up.
func (store *SideQuestions) AddExchange(ctx context.Context, id string, exchange sidequestion.Exchange) error {
	return insertExchange(ctx, store.database, id, exchange)
}

// execer runs a statement on the database or inside a transaction.
type execer interface {
	ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error)
}

func insertExchange(ctx context.Context, db execer, id string, exchange sidequestion.Exchange) error {
	if _, err := db.ExecContext(ctx, `INSERT INTO side_question_exchanges (id, side_question_id, question, answer,
		state, failure, error_message, asked_at, finished_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		exchange.ID, id, exchange.Question, exchange.Answer, exchange.State, exchange.Failure, exchange.ErrorMessage,
		exchange.AskedAt, exchange.FinishedAt); err != nil {
		return fmt.Errorf("insert side question exchange: %w", err)
	}
	return nil
}

// SaveExchange writes an exchange's state and answer; false when it is gone.
func (store *SideQuestions) SaveExchange(ctx context.Context, exchange sidequestion.Exchange) (bool, error) {
	result, err := store.database.ExecContext(ctx, `UPDATE side_question_exchanges SET answer = ?, state = ?,
		failure = ?, error_message = ?, asked_at = ?, finished_at = ? WHERE id = ?`, exchange.Answer, exchange.State,
		exchange.Failure, exchange.ErrorMessage, exchange.AskedAt, exchange.FinishedAt, exchange.ID)
	if err != nil {
		return false, fmt.Errorf("save side question exchange: %w", err)
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return false, fmt.Errorf("read saved side question rows: %w", err)
	}
	return affected > 0, nil
}

// Delete removes a side question; deleting an absent one is a no-op.
func (store *SideQuestions) Delete(ctx context.Context, id string) error {
	if _, err := store.database.ExecContext(ctx, `DELETE FROM side_questions WHERE id = ?`, id); err != nil {
		return fmt.Errorf("delete side question %q: %w", id, err)
	}
	return nil
}

// DeleteWorkspace removes the side questions of a workspace's chats.
func (store *SideQuestions) DeleteWorkspace(ctx context.Context, workspaceID string) error {
	if _, err := store.database.ExecContext(
		ctx, `DELETE FROM side_questions WHERE workspace_id = ?`, workspaceID,
	); err != nil {
		return fmt.Errorf("delete side questions of workspace %q: %w", workspaceID, err)
	}
	return nil
}

// FailRunning marks every running exchange as interrupted.
func (store *SideQuestions) FailRunning(ctx context.Context, finishedAt int64) error {
	if _, err := store.database.ExecContext(ctx, `UPDATE side_question_exchanges SET state = ?, failure = ?,
		finished_at = ? WHERE state = ?`, sidequestion.StateFailed, sidequestion.FailureInterrupted, finishedAt,
		sidequestion.StateRunning); err != nil {
		return fmt.Errorf("settle running side questions: %w", err)
	}
	return nil
}
