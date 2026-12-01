// Package credential stores the Yishan agent's provider credentials. Reads are
// served from memory (the SDK reads credentials hundreds of times per turn);
// every change is written through to a persistent backend before it becomes
// visible in memory.
package credential

import (
	"context"
	"encoding/json"
	"fmt"
	"sync"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/rs/zerolog/log"
)

// Backend persists credentials as opaque JSON blobs keyed by provider id.
// nativeagent/store.Credentials implements it.
type Backend interface {
	LoadAll(ctx context.Context) (map[string][]byte, error)
	Save(ctx context.Context, providerID string, credentialJSON []byte) error
	Delete(ctx context.Context, providerID string) error
}

// Store implements the SDK's credential store over a Backend.
type Store struct {
	backend Backend
	// memory has the SDK's in-memory auth storage semantics, including
	// resolving configuration values ($VAR, !command) in API keys on Read.
	memory *ai.InMemoryAuthStorage
	// mutations serialises Modify and Delete so the backend and memory change
	// in the same order.
	mutations sync.Mutex
}

var _ ai.CredentialStore = (*Store)(nil)

// Open loads every credential from backend. A row that no longer decodes is
// skipped with a warning and left in the backend untouched.
func Open(ctx context.Context, backend Backend) (*Store, error) {
	stored, err := backend.LoadAll(ctx)
	if err != nil {
		return nil, fmt.Errorf("load agent credentials: %w", err)
	}
	seed := make(map[string]ai.Credential, len(stored))
	for providerID, credentialJSON := range stored {
		var credential ai.Credential
		if err := json.Unmarshal(credentialJSON, &credential); err != nil {
			log.Warn().
				Err(err).
				Str("provider", providerID).
				Msg("ys credentials: skipping a stored credential that does not decode")
			continue
		}
		seed[providerID] = credential
	}
	return &Store{backend: backend, memory: ai.NewInMemoryAuthStorage(seed)}, nil
}

// Read returns providerID's credential with configuration values resolved, or
// nil when there is none.
func (s *Store) Read(ctx context.Context, providerID string) (*ai.Credential, error) {
	return s.memory.Read(ctx, providerID)
}

// List returns stored credential metadata without resolving values.
func (s *Store) List(ctx context.Context) ([]ai.CredentialInfo, error) {
	return s.memory.List(ctx)
}

// Modify runs fn with the current raw credential and persists its result
// before memory changes. A failed write leaves both unchanged. Once the write
// succeeded, memory commits even if ctx ends meanwhile: an OAuth refresh
// rotates the refresh token, so memory must never keep the old one.
func (s *Store) Modify(
	ctx context.Context,
	providerID string,
	fn func(current *ai.Credential) (*ai.Credential, error),
) (*ai.Credential, error) {
	if err := ctx.Err(); err != nil {
		return nil, context.Cause(ctx)
	}
	s.mutations.Lock()
	defer s.mutations.Unlock()
	return s.memory.Modify(
		context.WithoutCancel(ctx),
		providerID,
		func(current *ai.Credential) (*ai.Credential, error) {
			next, err := fn(current)
			if err != nil || next == nil {
				return next, err
			}
			credentialJSON, err := json.Marshal(next)
			if err != nil {
				return nil, fmt.Errorf("encode credential %s: %w", providerID, err)
			}
			if err := s.backend.Save(ctx, providerID, credentialJSON); err != nil {
				return nil, err
			}
			return next, nil
		},
	)
}

// Delete removes providerID's credential from the backend, then from memory.
func (s *Store) Delete(ctx context.Context, providerID string) error {
	if err := ctx.Err(); err != nil {
		return context.Cause(ctx)
	}
	s.mutations.Lock()
	defer s.mutations.Unlock()
	if err := s.backend.Delete(ctx, providerID); err != nil {
		return err
	}
	return s.memory.Delete(context.WithoutCancel(ctx), providerID)
}

// SaveAPIKey stores an API key for providerID, replacing any credential it had.
// key may be a configuration value such as $DEEPSEEK_API_KEY; env holds
// provider-scoped variables the key and the provider can reference.
func (s *Store) SaveAPIKey(ctx context.Context, providerID, key string, env map[string]string) error {
	if providerID == "" || key == "" {
		return &InvalidCredentialError{ProviderID: providerID, Reason: "provider and key are required"}
	}
	_, err := s.Modify(ctx, providerID, func(*ai.Credential) (*ai.Credential, error) {
		return &ai.Credential{Type: ai.CredentialAPIKey, Key: key, Env: env}, nil
	})
	return err
}

// InvalidCredentialError reports a credential the store refuses to save.
type InvalidCredentialError struct {
	ProviderID string
	Reason     string
}

func (e *InvalidCredentialError) Error() string {
	return fmt.Sprintf("ys credentials: invalid credential for %q: %s", e.ProviderID, e.Reason)
}
