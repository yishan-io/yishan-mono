package store

import (
	"context"
	"database/sql"
	"fmt"
	"sync"
	"time"

	"yishan/apps/cli/internal/workspace"
)

// PendingCleanup is one entry in the pending workspace cleanup retry
// queue: a closing workspace whose worktree is not removed yet. It is retried on
// the next cleanup tick or daemon restart.
type PendingCleanup struct {
	WorkspaceID      string `json:"workspaceId"`
	Path             string `json:"path"`
	Branch           string `json:"branch,omitempty"`
	RemoveBranch     bool   `json:"removeBranch,omitempty"`
	ForceWorktree    bool   `json:"forceWorktree,omitempty"`
	ForceBranch      bool   `json:"forceBranch,omitempty"`
	PostHook         string `json:"postHook,omitempty"`
	AgentSummaryDone bool   `json:"agentSummaryDone,omitempty"`
	CreatedAt        string `json:"createdAt"`
	UpdatedAt        string `json:"updatedAt"`
	Attempts         int    `json:"attempts"`
	LastError        string `json:"lastError,omitempty"`
}

// Cleanups persists the pending workspace cleanup retry queue in
// the pending_workspace_cleanups SQLite table.
type Cleanups struct {
	mu sync.Mutex
	db *sql.DB
}

// NewCleanups creates the workspace cleanup store.
func NewCleanups(database *sql.DB) *Cleanups {
	return &Cleanups{db: database}
}

// Add upserts a pending cleanup, preserving the retry history of an existing
// entry.
func (s *Cleanups) Add(item PendingCleanup) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	return upsertCleanup(context.Background(), s.db, item)
}

// AcceptClose queues the cleanup and marks its workspace closing in one
// transaction, so a closing workspace always has work left in the queue.
func (s *Cleanups) AcceptClose(ctx context.Context, item PendingCleanup) error {
	return s.inTransaction(ctx, func(tx *sql.Tx) error {
		if err := upsertCleanup(ctx, tx, item); err != nil {
			return err
		}
		return setWorkspaceStatus(ctx, tx, item.WorkspaceID, workspace.StatusClosing)
	})
}

// FinishClose drops the cleanup and marks its workspace closed in one
// transaction.
func (s *Cleanups) FinishClose(ctx context.Context, workspaceID string) error {
	return s.inTransaction(ctx, func(tx *sql.Tx) error {
		if _, err := tx.ExecContext(ctx,
			`DELETE FROM pending_workspace_cleanups WHERE workspace_id = ?`, workspaceID,
		); err != nil {
			return fmt.Errorf("remove pending cleanup: %w", err)
		}
		return setWorkspaceStatus(ctx, tx, workspaceID, workspace.StatusClosed)
	})
}

// ClearPostHook records that the post hook ran, so a retry does not run it again.
func (s *Cleanups) ClearPostHook(ctx context.Context, workspaceID string) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	_, err := s.db.ExecContext(ctx, `
		UPDATE pending_workspace_cleanups SET post_hook = NULL, updated_at = ? WHERE workspace_id = ?
	`, time.Now().UTC().Format(time.RFC3339Nano), workspaceID)
	return err
}

func (s *Cleanups) inTransaction(ctx context.Context, run func(*sql.Tx) error) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin workspace cleanup transaction: %w", err)
	}
	defer func() { _ = tx.Rollback() }() // no-op after commit
	if err := run(tx); err != nil {
		return err
	}
	return tx.Commit()
}

// execer runs a statement on the database or inside a transaction.
type execer interface {
	ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error)
}

// upsertCleanup leaves created_at, the attempts, the last error and the agent
// summary marker of an existing entry alone.
func upsertCleanup(ctx context.Context, db execer, item PendingCleanup) error {
	now := time.Now().UTC().Format(time.RFC3339Nano)
	_, err := db.ExecContext(ctx, `
		INSERT INTO pending_workspace_cleanups (
			workspace_id, path, branch, remove_branch, force_worktree, force_branch,
			post_hook, created_at, updated_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT(workspace_id) DO UPDATE SET
			path = excluded.path,
			branch = excluded.branch,
			remove_branch = excluded.remove_branch,
			force_worktree = excluded.force_worktree,
			force_branch = excluded.force_branch,
			post_hook = excluded.post_hook,
			updated_at = excluded.updated_at
	`,
		item.WorkspaceID, item.Path, nullableString(item.Branch), boolToInt(item.RemoveBranch),
		boolToInt(item.ForceWorktree), boolToInt(item.ForceBranch), nullableString(item.PostHook), now, now,
	)
	if err != nil {
		return fmt.Errorf("queue workspace cleanup: %w", err)
	}
	return nil
}

// setWorkspaceStatus accepts a workspace without a row: an open workspace may
// not be persisted yet.
func setWorkspaceStatus(ctx context.Context, db execer, workspaceID string, status workspace.Status) error {
	if _, err := db.ExecContext(ctx,
		`UPDATE workspaces SET status = ?, updated_at = datetime('now') WHERE id = ?`, status, workspaceID,
	); err != nil {
		return fmt.Errorf("mark workspace %s: %w", status, err)
	}
	return nil
}

// ClaimAgentSummary atomically records that this cleanup owns agent
// summarization. Only the caller that changes the false marker may summarize.
func (s *Cleanups) ClaimAgentSummary(workspaceID string) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	result, err := s.db.Exec(`
		UPDATE pending_workspace_cleanups
		SET agent_summary_done = 1, updated_at = ?
		WHERE workspace_id = ? AND agent_summary_done = 0
	`, time.Now().UTC().Format(time.RFC3339Nano), workspaceID)
	if err != nil {
		return false, err
	}
	rows, err := result.RowsAffected()
	if err != nil {
		return false, err
	}
	return rows == 1, nil
}

// Remove drops a pending cleanup entry.
func (s *Cleanups) Remove(workspaceID string) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	_, err := s.db.Exec(`DELETE FROM pending_workspace_cleanups WHERE workspace_id = ?`, workspaceID)
	return err
}

// List returns all pending cleanups.
func (s *Cleanups) List() ([]PendingCleanup, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	rows, err := s.db.Query(`
		SELECT workspace_id, path, branch, remove_branch, force_worktree, force_branch,
			post_hook, agent_summary_done, created_at, updated_at, attempts, last_error
		FROM pending_workspace_cleanups
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var items []PendingCleanup
	for rows.Next() {
		var item PendingCleanup
		var removeBranch, forceWorktree, forceBranch, agentSummaryDone int
		var branch, postHook, lastError sql.NullString
		if err := rows.Scan(
			&item.WorkspaceID, &item.Path, &branch, &removeBranch, &forceWorktree, &forceBranch,
			&postHook, &agentSummaryDone, &item.CreatedAt, &item.UpdatedAt, &item.Attempts, &lastError,
		); err != nil {
			return nil, err
		}
		item.Branch = branch.String
		item.RemoveBranch = removeBranch != 0
		item.ForceWorktree = forceWorktree != 0
		item.ForceBranch = forceBranch != 0
		item.PostHook = postHook.String
		item.AgentSummaryDone = agentSummaryDone != 0
		item.LastError = lastError.String
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if items == nil {
		items = []PendingCleanup{}
	}
	return items, nil
}

// MarkFailure records one failed retry attempt.
func (s *Cleanups) MarkFailure(workspaceID string, cleanupErr error) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	_, err := s.db.Exec(`
		UPDATE pending_workspace_cleanups
		SET attempts = attempts + 1, updated_at = ?, last_error = ?
		WHERE workspace_id = ?
	`, time.Now().UTC().Format(time.RFC3339Nano), cleanupErr.Error(), workspaceID)
	return err
}

func boolToInt(value bool) int {
	if value {
		return 1
	}
	return 0
}

func nullableString(value string) any {
	if value == "" {
		return nil
	}
	return value
}
