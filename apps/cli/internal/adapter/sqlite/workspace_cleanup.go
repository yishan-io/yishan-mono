package sqlite

import (
	"database/sql"
	"errors"
	"sync"
	"time"
)

// PendingWorkspaceCleanup is one entry in the pending workspace cleanup retry
// queue: a workspace whose close/removal was interrupted and will be retried
// on the next cleanup tick or daemon restart.
type PendingWorkspaceCleanup struct {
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

// WorkspaceCleanupStore persists the pending workspace cleanup retry queue in
// the pending_workspace_cleanups SQLite table.
type WorkspaceCleanupStore struct {
	mu sync.Mutex
	db *sql.DB
}

// NewWorkspaceCleanupStore creates the workspace cleanup store.
func NewWorkspaceCleanupStore(database *sql.DB) *WorkspaceCleanupStore {
	return &WorkspaceCleanupStore{db: database}
}

// Add upserts a pending cleanup, preserving the retry history of an existing
// entry.
func (s *WorkspaceCleanupStore) Add(item PendingWorkspaceCleanup) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	now := time.Now().UTC().Format(time.RFC3339Nano)
	item.UpdatedAt = now
	if item.CreatedAt == "" {
		item.CreatedAt = now
	}

	// Preserve the retry history of an existing entry (same as the old JSON store).
	var attempts int
	var lastError string
	var agentSummaryDone int
	err := s.db.QueryRow(
		`SELECT attempts, last_error, agent_summary_done FROM pending_workspace_cleanups WHERE workspace_id = ?`,
		item.WorkspaceID,
	).Scan(&attempts, &lastError, &agentSummaryDone)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	if err == nil {
		item.Attempts = attempts
		item.LastError = lastError
		item.AgentSummaryDone = agentSummaryDone != 0
	}

	_, err = s.db.Exec(
		`
		INSERT INTO pending_workspace_cleanups (
			workspace_id, path, branch, remove_branch, force_worktree, force_branch,
			post_hook, agent_summary_done, created_at, updated_at, attempts, last_error
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT(workspace_id) DO UPDATE SET
			path = excluded.path,
			branch = excluded.branch,
			remove_branch = excluded.remove_branch,
			force_worktree = excluded.force_worktree,
			force_branch = excluded.force_branch,
			post_hook = excluded.post_hook,
			agent_summary_done = excluded.agent_summary_done,
			created_at = excluded.created_at,
			updated_at = excluded.updated_at,
			attempts = excluded.attempts,
			last_error = excluded.last_error
	`,
		item.WorkspaceID,
		item.Path,
		nullableString(item.Branch),
		boolToInt(item.RemoveBranch),
		boolToInt(
			item.ForceWorktree,
		),
		boolToInt(item.ForceBranch),
		nullableString(item.PostHook),
		boolToInt(item.AgentSummaryDone),
		item.CreatedAt,
		item.UpdatedAt,
		item.Attempts,
		nullableString(item.LastError),
	)
	return err
}

// ClaimAgentSummary atomically records that this cleanup owns agent
// summarization. Only the caller that changes the false marker may summarize.
func (s *WorkspaceCleanupStore) ClaimAgentSummary(workspaceID string) (bool, error) {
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
func (s *WorkspaceCleanupStore) Remove(workspaceID string) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	_, err := s.db.Exec(`DELETE FROM pending_workspace_cleanups WHERE workspace_id = ?`, workspaceID)
	return err
}

// List returns all pending cleanups.
func (s *WorkspaceCleanupStore) List() ([]PendingWorkspaceCleanup, error) {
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

	var items []PendingWorkspaceCleanup
	for rows.Next() {
		var item PendingWorkspaceCleanup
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
		items = []PendingWorkspaceCleanup{}
	}
	return items, nil
}

// MarkFailure records one failed retry attempt.
func (s *WorkspaceCleanupStore) MarkFailure(workspaceID string, cleanupErr error) error {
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
