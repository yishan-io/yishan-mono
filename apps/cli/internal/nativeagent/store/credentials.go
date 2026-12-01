// Package store persists the Yishan agent's provider credentials in the daemon database.
package store

import (
	"context"
	"database/sql"
	"fmt"
	"slices"
	"time"
)

// Credentials persists the Yishan agent's provider credentials as
// opaque JSON, one row per provider. It never interprets the payload.
type Credentials struct{ database *sql.DB }

// NewCredentials creates the store over a migrated database.
func NewCredentials(database *sql.DB) *Credentials {
	return &Credentials{database: database}
}

// LoadAll returns every stored credential keyed by provider id.
func (store *Credentials) LoadAll(ctx context.Context) (map[string][]byte, error) {
	rows, err := store.database.QueryContext(ctx, `SELECT provider_id, credential_json FROM agent_credentials`)
	if err != nil {
		return nil, fmt.Errorf("read agent credentials: %w", err)
	}
	defer rows.Close() // read-only cursor; Err below reports iteration failures
	credentials := map[string][]byte{}
	for rows.Next() {
		var providerID string
		var credentialJSON []byte
		if err := rows.Scan(&providerID, &credentialJSON); err != nil {
			return nil, fmt.Errorf("scan agent credential: %w", err)
		}
		credentials[providerID] = credentialJSON
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("read agent credentials: %w", err)
	}
	return credentials, nil
}

// Save inserts or replaces one provider's credential.
func (store *Credentials) Save(ctx context.Context, providerID string, credentialJSON []byte) error {
	_, err := store.database.ExecContext(
		ctx,
		`INSERT INTO agent_credentials(provider_id, credential_json, updated_at) VALUES(?,?,?)
		ON CONFLICT(provider_id) DO UPDATE SET
			credential_json=excluded.credential_json, updated_at=excluded.updated_at`,
		providerID,
		string(credentialJSON),
		time.Now().UnixMilli(),
	)
	if err != nil {
		return fmt.Errorf("save agent credential %s: %w", providerID, err)
	}
	return nil
}

// Delete removes one provider's credential; deleting an absent one is a no-op.
func (store *Credentials) Delete(ctx context.Context, providerID string) error {
	if _, err := store.database.ExecContext(
		ctx,
		`DELETE FROM agent_credentials WHERE provider_id=?`,
		providerID,
	); err != nil {
		return fmt.Errorf("delete agent credential %s: %w", providerID, err)
	}
	return nil
}

// ImportIfEmpty stores credentials only while the store holds none (the
// agent's first start), so a credential the user deleted later is not
// imported again. It returns the provider ids it stored, sorted, or nil when
// the store already had credentials.
func (store *Credentials) ImportIfEmpty(ctx context.Context, credentials map[string][]byte) ([]string, error) {
	transaction, err := store.database.BeginTx(ctx, nil)
	if err != nil {
		return nil, fmt.Errorf("begin agent credential import: %w", err)
	}
	defer transaction.Rollback() // best-effort cleanup after a failed import; no-op after commit
	var stored int
	if err := transaction.QueryRowContext(ctx, `SELECT COUNT(*) FROM agent_credentials`).Scan(&stored); err != nil {
		return nil, fmt.Errorf("count agent credentials: %w", err)
	}
	if stored > 0 || len(credentials) == 0 {
		return nil, nil
	}
	imported, err := insertMissingCredentials(ctx, transaction, credentials, time.Now().UnixMilli())
	if err != nil {
		return nil, err
	}
	if err := transaction.Commit(); err != nil {
		return nil, fmt.Errorf("commit agent credential import: %w", err)
	}
	return imported, nil
}

func insertMissingCredentials(
	ctx context.Context,
	transaction *sql.Tx,
	credentials map[string][]byte,
	now int64,
) ([]string, error) {
	var imported []string
	for providerID, credentialJSON := range credentials {
		result, err := transaction.ExecContext(
			ctx,
			`INSERT OR IGNORE INTO agent_credentials(provider_id, credential_json, updated_at) VALUES(?,?,?)`,
			providerID,
			string(credentialJSON),
			now,
		)
		if err != nil {
			return nil, fmt.Errorf("import agent credential %s: %w", providerID, err)
		}
		if inserted, err := result.RowsAffected(); err == nil && inserted > 0 {
			imported = append(imported, providerID)
		}
	}
	slices.Sort(imported)
	return imported, nil
}
