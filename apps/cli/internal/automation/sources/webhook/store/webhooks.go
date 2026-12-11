// Package store persists the webhooks of this daemon in SQLite.
package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"yishan/apps/cli/internal/automation/sources/webhook"
)

// Webhooks persists webhooks with their secrets.
type Webhooks struct {
	database *sql.DB
}

// NewWebhooks creates a webhook store backed by database.
func NewWebhooks(database *sql.DB) *Webhooks {
	return &Webhooks{database: database}
}

// Create inserts a webhook and its secret.
func (store *Webhooks) Create(ctx context.Context, created webhook.Webhook, secret string) error {
	if _, err := store.database.ExecContext(ctx, `INSERT INTO event_hooks (hook_id, label, url, secret, created_at)
		VALUES (?, ?, ?, ?, ?)`, created.ID, created.Label, created.URL, secret, created.CreatedAt); err != nil {
		return fmt.Errorf("insert webhook: %w", err)
	}
	return nil
}

// List returns the webhooks without their secrets, newest first.
func (store *Webhooks) List(ctx context.Context) ([]webhook.Webhook, error) {
	rows, err := store.database.QueryContext(ctx, `SELECT hook_id, label, url, created_at FROM event_hooks
		ORDER BY created_at DESC, hook_id`)
	if err != nil {
		return nil, fmt.Errorf("list webhooks: %w", err)
	}
	defer rows.Close()
	webhooks := make([]webhook.Webhook, 0)
	for rows.Next() {
		var found webhook.Webhook
		if err := rows.Scan(&found.ID, &found.Label, &found.URL, &found.CreatedAt); err != nil {
			return nil, fmt.Errorf("scan webhook: %w", err)
		}
		webhooks = append(webhooks, found)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate webhooks: %w", err)
	}
	return webhooks, nil
}

// Get returns one webhook and its secret.
func (store *Webhooks) Get(ctx context.Context, webhookID string) (webhook.Webhook, string, error) {
	var found webhook.Webhook
	var secret string
	err := store.database.QueryRowContext(ctx, `SELECT hook_id, label, url, created_at, secret FROM event_hooks
		WHERE hook_id = ?`, webhookID).Scan(&found.ID, &found.Label, &found.URL, &found.CreatedAt, &secret)
	if errors.Is(err, sql.ErrNoRows) {
		return webhook.Webhook{}, "", fmt.Errorf("get webhook %q: %w", webhookID, webhook.ErrNotFound)
	}
	if err != nil {
		return webhook.Webhook{}, "", fmt.Errorf("get webhook %q: %w", webhookID, err)
	}
	return found, secret, nil
}

// Delete removes a webhook and its secret.
func (store *Webhooks) Delete(ctx context.Context, webhookID string) error {
	result, err := store.database.ExecContext(ctx, `DELETE FROM event_hooks WHERE hook_id = ?`, webhookID)
	if err != nil {
		return fmt.Errorf("delete webhook %q: %w", webhookID, err)
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return fmt.Errorf("read deleted webhook rows: %w", err)
	}
	if affected == 0 {
		return fmt.Errorf("delete webhook %q: %w", webhookID, webhook.ErrNotFound)
	}
	return nil
}
