package sqlite

import (
	"context"
	"database/sql"
	"fmt"
	"slices"
	"time"
)

// AgentCredentialStore persists the Yishan agent's provider credentials as
// opaque JSON, one row per provider. It never interprets the payload.
type AgentCredentialStore struct{ database *sql.DB }

// NewAgentCredentialStore creates the store over a migrated database.
func NewAgentCredentialStore(database *sql.DB) *AgentCredentialStore {
	return &AgentCredentialStore{database: database}
}

// LoadAll returns every stored credential keyed by provider id.
func (store *AgentCredentialStore) LoadAll(ctx context.Context) (map[string][]byte, error) {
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
func (store *AgentCredentialStore) Save(ctx context.Context, providerID string, credentialJSON []byte) error {
	_, err := store.database.ExecContext(ctx, `INSERT INTO agent_credentials(provider_id, credential_json, updated_at) VALUES(?,?,?)
		ON CONFLICT(provider_id) DO UPDATE SET credential_json=excluded.credential_json, updated_at=excluded.updated_at`,
		providerID, string(credentialJSON), time.Now().UnixMilli())
	if err != nil {
		return fmt.Errorf("save agent credential %s: %w", providerID, err)
	}
	return nil
}

// Delete removes one provider's credential; deleting an absent one is a no-op.
func (store *AgentCredentialStore) Delete(ctx context.Context, providerID string) error {
	if _, err := store.database.ExecContext(ctx, `DELETE FROM agent_credentials WHERE provider_id=?`, providerID); err != nil {
		return fmt.Errorf("delete agent credential %s: %w", providerID, err)
	}
	return nil
}

// ImportOnce copies credentials from source unless that source was imported
// before. Providers that already have a credential keep it. The copy and the
// import record commit together. It returns the provider ids it inserted,
// sorted, or nil when source was already imported.
func (store *AgentCredentialStore) ImportOnce(ctx context.Context, source string, credentials map[string][]byte) ([]string, error) {
	transaction, err := store.database.BeginTx(ctx, nil)
	if err != nil {
		return nil, fmt.Errorf("begin agent credential import: %w", err)
	}
	defer transaction.Rollback() // best-effort cleanup after a failed import; no-op after commit
	now := time.Now().UnixMilli()
	result, err := transaction.ExecContext(ctx, `INSERT OR IGNORE INTO agent_credential_imports(source, imported_at) VALUES(?,?)`, source, now)
	if err != nil {
		return nil, fmt.Errorf("record agent credential import %s: %w", source, err)
	}
	recorded, err := result.RowsAffected()
	if err != nil {
		return nil, fmt.Errorf("record agent credential import %s: %w", source, err)
	}
	if recorded == 0 {
		return nil, nil // source was imported before
	}
	imported, err := insertMissingCredentials(ctx, transaction, credentials, now)
	if err != nil {
		return nil, err
	}
	if err := transaction.Commit(); err != nil {
		return nil, fmt.Errorf("commit agent credential import %s: %w", source, err)
	}
	return imported, nil
}

func insertMissingCredentials(ctx context.Context, transaction *sql.Tx, credentials map[string][]byte, now int64) ([]string, error) {
	var imported []string
	for providerID, credentialJSON := range credentials {
		result, err := transaction.ExecContext(ctx, `INSERT OR IGNORE INTO agent_credentials(provider_id, credential_json, updated_at) VALUES(?,?,?)`,
			providerID, string(credentialJSON), now)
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
