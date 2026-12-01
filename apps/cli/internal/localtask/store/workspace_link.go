package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"github.com/google/uuid"

	"yishan/apps/cli/internal/localtask"
)

// LinkWorkspace reuses an active pair or creates a new historical link.
func (store *Tasks) LinkWorkspace(
	ctx context.Context,
	link localtask.WorkspaceLink,
) (localtask.WorkspaceLink, error) {
	if link.ID == "" {
		link.ID = uuid.NewString()
	}
	if err := localtask.ValidateWorkspaceLink(link); err != nil {
		return localtask.WorkspaceLink{}, err
	}
	return store.insertWorkspaceLink(ctx, link)
}

func (store *Tasks) insertWorkspaceLink(
	ctx context.Context,
	link localtask.WorkspaceLink,
) (localtask.WorkspaceLink, error) {
	transaction, err := store.database.BeginTx(ctx, nil)
	if err != nil {
		return localtask.WorkspaceLink{}, fmt.Errorf("begin link workspace: %w", err)
	}
	defer transaction.Rollback() // best-effort cleanup; commit or the operation error is authoritative
	linked, err := insertWorkspaceLinkInTx(ctx, transaction, link)
	if err != nil {
		return localtask.WorkspaceLink{}, err
	}
	if err := transaction.Commit(); err != nil {
		return localtask.WorkspaceLink{}, fmt.Errorf("commit link workspace: %w", err)
	}
	return linked, nil
}

func insertWorkspaceLinkInTx(
	ctx context.Context,
	transaction *sql.Tx,
	link localtask.WorkspaceLink,
) (localtask.WorkspaceLink, error) {
	result, err := transaction.ExecContext(ctx, `INSERT INTO local_task_workspace_links (`+linkColumns+`)
		VALUES (?, ?, ?, ?, datetime('now'), ?)
		ON CONFLICT(local_task_id, workspace_id) WHERE unlinked_at IS NULL DO `+
		`NOTHING`, link.ID, link.LocalTaskID, link.WorkspaceID,
		link.Status, link.UnlinkedAt)
	if err != nil {
		return localtask.WorkspaceLink{}, fmt.Errorf("link local task to workspace: %w", err)
	}
	inserted, err := result.RowsAffected()
	if err != nil {
		return localtask.WorkspaceLink{}, fmt.Errorf("read inserted workspace link rows: %w", err)
	}
	if inserted == 0 {
		existing, err := scanWorkspaceLink(transaction.QueryRowContext(ctx,
			`SELECT `+linkColumns+` FROM local_task_workspace_links
			WHERE local_task_id = ? AND workspace_id = ? AND unlinked_at IS NULL`, link.LocalTaskID, link.WorkspaceID))
		if err != nil {
			return localtask.WorkspaceLink{}, fmt.Errorf("get active workspace link: %w", err)
		}
		return existing, nil
	}
	return getWorkspaceLinkInTx(ctx, transaction, link.ID)
}

// UnlinkWorkspace keeps link history while removing the current association.
func (store *Tasks) UnlinkWorkspace(ctx context.Context, linkID string) error {
	result, err := store.database.ExecContext(ctx, `UPDATE local_task_workspace_links
		SET status = 'cancelled', unlinked_at = datetime('now') WHERE id = ? AND unlinked_at IS NULL`, linkID)
	if err != nil {
		return fmt.Errorf("unlink local task from workspace: %w", err)
	}
	return requireWorkspaceLinkUpdated(result)
}

// UpdateWorkspaceLinkStatus changes a link lifecycle status transactionally.
func (store *Tasks) UpdateWorkspaceLinkStatus(
	ctx context.Context,
	linkID string,
	status localtask.Status,
) (localtask.WorkspaceLink, error) {
	if err := localtask.ValidateLinkStatus(status); err != nil {
		return localtask.WorkspaceLink{}, err
	}
	transaction, err := store.database.BeginTx(ctx, nil)
	if err != nil {
		return localtask.WorkspaceLink{}, fmt.Errorf("begin update workspace link status: %w", err)
	}
	link, err := updateWorkspaceLinkStatus(ctx, transaction, linkID, status)
	if err != nil {
		_ = transaction.Rollback() // best-effort cleanup; the operation error is authoritative
		return localtask.WorkspaceLink{}, err
	}
	if err := transaction.Commit(); err != nil {
		return localtask.WorkspaceLink{}, fmt.Errorf("commit workspace link status: %w", err)
	}
	return link, nil
}

func updateWorkspaceLinkStatus(
	ctx context.Context,
	transaction *sql.Tx,
	linkID string,
	status localtask.Status,
) (localtask.WorkspaceLink, error) {
	link, err := getWorkspaceLinkInTx(ctx, transaction, linkID)
	if err != nil {
		return localtask.WorkspaceLink{}, err
	}
	if link.UnlinkedAt != nil {
		return localtask.WorkspaceLink{}, localtask.ErrInvalidLink
	}
	row := transaction.QueryRowContext(ctx, `UPDATE local_task_workspace_links SET status = ? WHERE id = ?
		RETURNING `+linkColumns, status, linkID)
	updated, err := scanWorkspaceLink(row)
	if err != nil {
		return localtask.WorkspaceLink{}, fmt.Errorf("update workspace link status: %w", err)
	}
	return updated, nil
}

func getWorkspaceLinkInTx(ctx context.Context, transaction *sql.Tx, linkID string) (localtask.WorkspaceLink, error) {
	link, err := scanWorkspaceLink(transaction.QueryRowContext(ctx,
		`SELECT `+linkColumns+` FROM local_task_workspace_links WHERE id = ?`, linkID))
	if errors.Is(err, sql.ErrNoRows) {
		return localtask.WorkspaceLink{}, localtask.ErrLinkNotFound
	}
	if err != nil {
		return localtask.WorkspaceLink{}, fmt.Errorf("get local task workspace link: %w", err)
	}
	return link, nil
}

// ListWorkspaceLinks loads all task links for a workspace, newest first.
func (store *Tasks) ListWorkspaceLinks(
	ctx context.Context,
	workspaceID string,
) ([]localtask.WorkspaceLink, error) {
	return store.listWorkspaceLinks(ctx, `SELECT `+linkColumns+` FROM local_task_workspace_links
		WHERE workspace_id = ? ORDER BY linked_at DESC, id`, workspaceID)
}

// ListTaskLinks loads all workspace links for a Local Task, newest first.
func (store *Tasks) ListTaskLinks(ctx context.Context, taskID string) ([]localtask.WorkspaceLink, error) {
	return store.listWorkspaceLinks(ctx, `SELECT `+linkColumns+` FROM local_task_workspace_links
		WHERE local_task_id = ? ORDER BY linked_at DESC, id`, taskID)
}

func (store *Tasks) listWorkspaceLinks(
	ctx context.Context,
	query string,
	identifier string,
) ([]localtask.WorkspaceLink, error) {
	rows, err := store.database.QueryContext(ctx, query, identifier)
	if err != nil {
		return nil, fmt.Errorf("list local task workspace links: %w", err)
	}
	defer rows.Close()
	return scanWorkspaceLinks(rows)
}
