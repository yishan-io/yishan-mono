// Package store persists the GitHub webhooks of this daemon and the sender
// allowlist in SQLite.
package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"yishan/apps/cli/internal/automation/sources/github"
)

const hookColumns = `hook_id, repo, COALESCE(gh_hook_id, 0), url, secret, state, last_error, created_at`

// Hooks persists GitHub webhooks with their secrets, and whose events they
// take.
type Hooks struct {
	database *sql.DB
}

// NewHooks creates a GitHub webhook store backed by database.
func NewHooks(database *sql.DB) *Hooks {
	return &Hooks{database: database}
}

// Create inserts a webhook whose id on GitHub is not known yet.
func (store *Hooks) Create(ctx context.Context, hook github.Hook) error {
	if _, err := store.database.ExecContext(ctx, `INSERT INTO github_hooks (hook_id, repo, url, secret, state,
		last_error, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, hook.ID, hook.Repo, hook.URL,
		hook.Secret, hook.State, hook.LastError, hook.CreatedAt, hook.CreatedAt); err != nil {
		return fmt.Errorf("insert the GitHub webhook of %q: %w", hook.Repo, err)
	}
	return nil
}

// List returns the webhooks by repository.
func (store *Hooks) List(ctx context.Context) ([]github.Hook, error) {
	rows, err := store.database.QueryContext(ctx, `SELECT `+hookColumns+` FROM github_hooks ORDER BY repo`)
	if err != nil {
		return nil, fmt.Errorf("list GitHub webhooks: %w", err)
	}
	defer rows.Close()
	hooks := make([]github.Hook, 0)
	for rows.Next() {
		hook, err := scanHook(rows)
		if err != nil {
			return nil, fmt.Errorf("scan GitHub webhook: %w", err)
		}
		hooks = append(hooks, hook)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate GitHub webhooks: %w", err)
	}
	return hooks, nil
}

// Get returns one webhook.
func (store *Hooks) Get(ctx context.Context, hookID string) (github.Hook, error) {
	return store.find(ctx, "hook_id", hookID)
}

// ByRepo returns the webhook of a repository.
func (store *Hooks) ByRepo(ctx context.Context, repo string) (github.Hook, error) {
	return store.find(ctx, "repo", repo)
}

func (store *Hooks) find(ctx context.Context, column, value string) (github.Hook, error) {
	hook, err := scanHook(store.database.QueryRowContext(ctx,
		`SELECT `+hookColumns+` FROM github_hooks WHERE `+column+` = ?`, value))
	if errors.Is(err, sql.ErrNoRows) {
		return github.Hook{}, fmt.Errorf("get GitHub webhook %q: %w", value, github.ErrHookNotFound)
	}
	if err != nil {
		return github.Hook{}, fmt.Errorf("get GitHub webhook %q: %w", value, err)
	}
	return hook, nil
}

func scanHook(row interface{ Scan(...any) error }) (github.Hook, error) {
	var hook github.Hook
	err := row.Scan(&hook.ID, &hook.Repo, &hook.GitHubID, &hook.URL, &hook.Secret, &hook.State, &hook.LastError,
		&hook.CreatedAt)
	return hook, err
}

// SetInstalled records the id GitHub gave a webhook and makes it active.
func (store *Hooks) SetInstalled(ctx context.Context, hookID string, githubID int64, at string) error {
	if _, err := store.database.ExecContext(ctx, `UPDATE github_hooks SET gh_hook_id = ?, state = ?, last_error = '',
		updated_at = ? WHERE hook_id = ?`, githubID, github.StateActive, at, hookID); err != nil {
		return fmt.Errorf("record the installed GitHub webhook %q: %w", hookID, err)
	}
	return nil
}

// SetState changes the state of a webhook; a missing one is left alone.
func (store *Hooks) SetState(ctx context.Context, hookID string, state github.State, lastError, at string) error {
	if _, err := store.database.ExecContext(ctx, `UPDATE github_hooks SET state = ?, last_error = ?, updated_at = ?
		WHERE hook_id = ?`, state, lastError, at, hookID); err != nil {
		return fmt.Errorf("set the state of GitHub webhook %q: %w", hookID, err)
	}
	return nil
}

// Delete removes a webhook and its secret.
func (store *Hooks) Delete(ctx context.Context, hookID string) error {
	if _, err := store.database.ExecContext(ctx, `DELETE FROM github_hooks WHERE hook_id = ?`, hookID); err != nil {
		return fmt.Errorf("delete GitHub webhook %q: %w", hookID, err)
	}
	return nil
}

// Senders returns the sender allowlist; it is empty until one is stored.
func (store *Hooks) Senders(ctx context.Context) ([]string, error) {
	rows, err := store.database.QueryContext(ctx, `SELECT login FROM github_senders ORDER BY login`)
	if err != nil {
		return nil, fmt.Errorf("list GitHub senders: %w", err)
	}
	defer rows.Close()
	logins := make([]string, 0)
	for rows.Next() {
		var login string
		if err := rows.Scan(&login); err != nil {
			return nil, fmt.Errorf("scan GitHub sender: %w", err)
		}
		logins = append(logins, login)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate GitHub senders: %w", err)
	}
	return logins, nil
}

// SetSenders replaces the sender allowlist.
func (store *Hooks) SetSenders(ctx context.Context, logins []string) error {
	tx, err := store.database.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin GitHub senders: %w", err)
	}
	defer tx.Rollback() // no-op after commit
	if _, err := tx.ExecContext(ctx, `DELETE FROM github_senders`); err != nil {
		return fmt.Errorf("clear GitHub senders: %w", err)
	}
	for _, login := range logins {
		if _, err := tx.ExecContext(ctx, `INSERT INTO github_senders (login) VALUES (?)`, login); err != nil {
			return fmt.Errorf("insert GitHub sender: %w", err)
		}
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit GitHub senders: %w", err)
	}
	return nil
}
