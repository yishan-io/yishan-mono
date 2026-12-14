package store

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"yishan/apps/cli/internal/sandbox"
)

// Domains persists the domains chats and runs reached or were refused.
type Domains struct {
	database *sql.DB
}

// NewDomains creates a store backed by database.
func NewDomains(database *sql.DB) *Domains {
	return &Domains{database: database}
}

// Add merges domains into the ones of the same chat or run, then drops the
// old ones. A dismissed domain stays dismissed.
func (store *Domains) Add(ctx context.Context, domains []sandbox.Domain) error {
	tx, err := store.database.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin sandbox domains: %w", err)
	}
	defer tx.Rollback()
	for _, domain := range domains {
		if _, err := tx.ExecContext(ctx, `INSERT INTO sandbox_domains (session_id, domain, blocked, owner_kind,
			workspace_id, project_id, title, count, last_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT (session_id, domain, blocked) DO UPDATE SET
				count = count + excluded.count, last_at = excluded.last_at`,
			domain.SessionID, domain.Domain, domain.Blocked, domain.OwnerKind, domain.WorkspaceID, domain.ProjectID,
			domain.Title, domain.Count, domain.LastAt.UnixMilli()); err != nil {
			return fmt.Errorf("save sandbox domain: %w", err)
		}
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM sandbox_domains WHERE last_at < ? OR rowid NOT IN
		(SELECT rowid FROM sandbox_domains ORDER BY last_at DESC LIMIT ?)`,
		time.Now().Add(-maxAge).UnixMilli(), maxRows); err != nil {
		return fmt.Errorf("drop old sandbox domains: %w", err)
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit sandbox domains: %w", err)
	}
	return nil
}

// List returns the domains of a project, of a session or all, latest first.
func (store *Domains) List(ctx context.Context, params sandbox.ListDomainsParams) ([]sandbox.Domain, error) {
	rows, err := store.database.QueryContext(ctx, `SELECT session_id, domain, blocked, dismissed, owner_kind,
		workspace_id, project_id, title, count, last_at FROM sandbox_domains
		WHERE (? = '' OR project_id = ?) AND (? = '' OR session_id = ?) AND last_at >= ?
		ORDER BY last_at DESC, domain LIMIT ?`,
		params.ProjectID, params.ProjectID, params.SessionID, params.SessionID,
		time.Now().Add(-maxAge).UnixMilli(), maxListed)
	if err != nil {
		return nil, fmt.Errorf("list sandbox domains: %w", err)
	}
	defer rows.Close()
	domains := make([]sandbox.Domain, 0)
	for rows.Next() {
		var domain sandbox.Domain
		var lastAt int64
		if err := rows.Scan(&domain.SessionID, &domain.Domain, &domain.Blocked, &domain.Dismissed, &domain.OwnerKind,
			&domain.WorkspaceID, &domain.ProjectID, &domain.Title, &domain.Count, &lastAt); err != nil {
			return nil, fmt.Errorf("scan sandbox domain: %w", err)
		}
		domain.LastAt = time.UnixMilli(lastAt).UTC()
		domains = append(domains, domain)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate sandbox domains: %w", err)
	}
	return domains, nil
}

// Clear deletes the domains of a project, or all without one.
func (store *Domains) Clear(ctx context.Context, projectID string) error {
	if _, err := store.database.ExecContext(ctx,
		`DELETE FROM sandbox_domains WHERE ? = '' OR project_id = ?`, projectID, projectID); err != nil {
		return fmt.Errorf("clear sandbox domains: %w", err)
	}
	return nil
}

// Dismiss marks a refused domain of a session as seen.
func (store *Domains) Dismiss(ctx context.Context, sessionID, domain string) error {
	if _, err := store.database.ExecContext(ctx,
		`UPDATE sandbox_domains SET dismissed = 1 WHERE session_id = ? AND domain = ? AND blocked = 1`,
		sessionID, domain); err != nil {
		return fmt.Errorf("dismiss sandbox domain: %w", err)
	}
	return nil
}
